"use client";
/**
 * REC-7: the doctor reports a notifiable disease from the consultation. A recorded diagnosis on the hospital's approved list says so by itself; any other
 * disease of the list can be reported by hand. A verified laboratory result that names such a disease asks the same, here and on the order of the
 * laboratory; nothing is sent before a person presses the button. The report reaches the surveillance officer's signals. It never blocks the visit.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {BellRing,CheckCircle2} from "lucide-react";
import {call} from "../../lib/programmes/client";
import {answerLostText} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {conditionFor,conditionForResult,diagnosisSource,resultSource,type Condition} from "../../lib/programmes/notifiable.mjs";
import {intentIds} from "../../lib/uuid";
import {InFrontDialog} from "../dashboards/kit";
type Dx={diagnosisId:string;code:string;display:string};
/** A verified laboratory result. */
export type ReportableResult={resultId:string;testCode:string;analyteCode:string;value:string};
const words={
 en:{open:"Report disease",title:"Report a notifiable disease",must:(n:string,h:number)=>n+" is a notifiable disease: report it within "+h+" hours.",from:"Laboratory result",which:"Disease",choose:"Choose the disease",send:"Send the report",sending:"Sending…",
  done:"Reported to the surveillance officer.",reported:"Reported",none:"The hospital has not approved its list of notifiable diseases yet. The medical director approves it on the Disease signals page.",
  unread:"The list of notifiable diseases could not be read. Try again.",failed:"The report was not sent. Try again; it is never sent twice."},
 fr:{open:"Déclarer une maladie",title:"Déclarer une maladie à déclaration obligatoire",must:(n:string,h:number)=>n+" est une maladie à déclaration obligatoire : déclarez-la dans les "+h+" heures.",from:"Résultat de laboratoire",which:"Maladie",choose:"Choisissez la maladie",send:"Envoyer la déclaration",sending:"Envoi…",
  done:"Déclarée au responsable de la surveillance.",reported:"Déclarée",none:"L’hôpital n’a pas encore approuvé sa liste de maladies à déclaration obligatoire. Le directeur médical l’approuve dans la page des signaux.",
  unread:"La liste des maladies à déclaration obligatoire n’a pas pu être lue. Réessayez.",failed:"La déclaration n’a pas été envoyée. Réessayez ; elle n’est jamais envoyée deux fois."}
} as const;
/** promptOnly: shows only what a result or a diagnosis asks for, without the button for any other disease (the laboratory order). */
export function ReportDisease({lang,patientId,encounterId,diagnoses=[],results=[],promptOnly=false,box="cvw-allergy-stop"}:{lang:"en"|"fr";patientId:string;encounterId:string|null;diagnoses?:Dx[];results?:ReportableResult[];promptOnly?:boolean;box?:string}){
 const t=words[lang],[conditions,setConditions]=useState<Condition[]|null>(null),[denied,setDenied]=useState(false),[reported,setReported]=useState<Set<string>>(new Set());
 const [open,setOpen]=useState(false),[chosen,setChosen]=useState(""),[busy,setBusy]=useState(false),[state,setState]=useState<"ok"|"failed"|"lost"|null>(null),keys=useRef(intentIds());
 const load=useCallback(async()=>{const r=await call<{items:Condition[]}>("GET","sur/conditions");
  if(r.ok){setConditions(r.data.items.filter(x=>x.status==="ACTIVE"));setDenied(false);}else{setConditions(null);setDenied(r.status===401||r.status===403);}
  const s=await call<{items:{sourceRef:string}[]}>("GET","sur/signals?page=0&size=100");if(s.ok)setReported(new Set(s.data.items.map(x=>x.sourceRef)));},[]);
 useEffect(()=>{void load();},[load]);
 if(denied)return null;
 const name=(c:Condition)=>lang==="fr"?c.labelFr:c.labelEn;
 const due=conditions?[...diagnoses.flatMap(d=>{const c=conditionFor(d.code,conditions);return c&&d.diagnosisId?[{source:diagnosisSource(d.diagnosisId),type:"DIAGNOSIS" as const,said:"",c}]:[];}),
  ...results.flatMap(r=>{const c=conditionForResult(r,conditions);return c&&r.resultId?[{source:resultSource(r.resultId),type:"LAB" as const,said:r.value,c}]:[];})]:[];
 const send=async(condition:string,source:string,evidence:string,type:"DIAGNOSIS"|"LAB"|"MANUAL")=>{
  if(busy)return;setBusy(true);setState(null);
  const intent=source+" "+condition;
  try{const r=await call<{id:string}>("POST","sur/signals",{sourceRef:source,sourceVersion:1,condition,ruleRef:type==="MANUAL"?null:"approved-condition-list",patient:patientId.toLowerCase(),encounter:encounterId?.toLowerCase()??null,
    observedAt:new Date().toISOString(),signalType:type,evidence:[evidence],synthetic:false},keys.current.id(intent));
   keys.current.settle(intent,r.ok?200:r.status);
   if(r.ok){setReported(s=>new Set([...s,source]));setChosen("");}
   // A lost answer may be saved: not called "not sent"; the next press is the same report (lib/answer-lost.ts).
   setState(r.ok?"ok":mayBeSaved({status:r.status,code:r.code})?"lost":"failed");
  }finally{setBusy(false);}
 };
 return <div className="cvw-noprint">
  {due.map(({source,type,said,c})=>{const sent=reported.has(source);return <div key={source} className={box} role="status">
   <p>{said&&t.from+": "+said+". "}{t.must(name(c),c.notifyWithinHours)}</p>
   {sent?<p><CheckCircle2 size={18} aria-hidden="true"/> {t.reported}</p>:
    <button type="button" className="button-primary" disabled={busy} onClick={()=>void send(c.code,source,source,type)}><BellRing size={18} aria-hidden="true"/>{busy?t.sending:t.send}</button>}</div>;})}
  {!promptOnly&&encounterId&&<button type="button" className="sm" onClick={()=>{setState(null);setOpen(true);if(!conditions)void load();}}><BellRing size={18} aria-hidden="true"/>{t.open}</button>}
  {!open&&state&&<p role={state==="ok"?"status":"alert"}>{state==="ok"?t.done:state==="lost"?answerLostText(lang):t.failed}</p>}
  <InFrontDialog open={open} onClose={()=>setOpen(false)} title={t.title} icon={BellRing} lang={lang} busy={busy} saved={state==="ok"}>{open&&<form className="form-stack" onSubmit={e=>{e.preventDefault();
    if(chosen&&encounterId)void send(chosen,"visit:"+encounterId.toLowerCase(),"encounter:"+encounterId.toLowerCase(),"MANUAL");}}>
   {conditions===null?<p role="alert">{t.unread}</p>:conditions.length===0?<p role="status">{t.none}</p>:<>
    <label>{t.which}<select required value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">{t.choose}</option>{conditions.map(c=><option key={c.id} value={c.code}>{name(c)}</option>)}</select></label>
    <button type="submit" className="button-primary" disabled={busy||!chosen}><BellRing size={18} aria-hidden="true"/>{busy?t.sending:t.send}</button></>}
   {state&&<p role={state==="ok"?"status":"alert"}>{state==="ok"?t.done:state==="lost"?answerLostText(lang):t.failed}</p>}</form>}</InFrontDialog>
 </div>;
}
