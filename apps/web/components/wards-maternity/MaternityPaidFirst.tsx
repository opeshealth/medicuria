"use client";
/** On a woman's antenatal page: her arrival for a visit, and her planned birth, where the hospital asks for the payment first (V1396). */
import {useCallback,useEffect,useRef,useState} from "react";
import {newIntentKey} from "../../lib/clinical-bff";
import {maternity,refusal,type PlannedCare,type PlannedCareList} from "../../lib/maternity/client";
import {isPaymentWait} from "../../lib/payment-state";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {PaidFirst,type PaidFirstWords} from "../ui/PaidFirst";
import {Card} from "../drawn-work/DrawnWork";

const WORDS:Record<PlannedCare["kind"],PaidFirstWords>={
 ANTENATAL:{title:["Antenatal visit","Consultation prénatale"],plan:["Patient arrived","Patiente arrivée"],start:["Start visit","Commencer la visite"],waiting:["arrived","arrivée"],started:["visit started","visite commencée"]},
 BIRTH:{title:["Planned birth","Accouchement prévu"],plan:["Plan the birth","Prévoir l'accouchement"],start:["Receive for the birth","Accueillir pour l'accouchement"],waiting:["planned","prévu"],started:["received","accueillie"]}};
const MODES:[string,string,string][]=[["NORMAL","Normal birth","Accouchement normal"],["ASSISTED","Assisted birth","Accouchement assisté"],["CAESAREAN","Caesarean","Césarienne"]];

/** {@code recorded} changes when a visit was recorded, so the line is read again. */
export function MaternityPaidFirst({pregnancyId,lang,recorded}:{pregnancyId:string;lang:"en"|"fr";recorded:number}){
 const [data,setData]=useState<PlannedCareList|null>(null),[mode,setMode]=useState("CAESAREAN"),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const mayAct=useMayRead("maternityForms"),intent=useRef<{of:string;id:string}|null>(null);
 const load=useCallback(async()=>{const r=await maternity<PlannedCareList>("GET","planned-care");if(r.ok)setData(r.data);},[]);
 useEffect(()=>{void load();},[load,pregnancyId,recorded]);
 useAutoRefresh(()=>{if(!busy)void load();},!!data&&(data.visitPaidFirst||data.birthPaidFirst));
 const send=async(path:string,body:Record<string,unknown>)=>{
  if(busy)return;setBusy(true);setNotice("");
  // The same press sent again after a lost reply keeps its number.
  const of=path+JSON.stringify(body);if(intent.current?.of!==of)intent.current={of,id:newIntentKey()};
  const r=await maternity<unknown>("POST",path,{body,commandId:intent.current.id});
  if(r.ok)intent.current=null;else setNotice(refusal(lang,r));
  await load();setBusy(false);
 };
 if(!data)return null;
 const own=data.items.filter(x=>x.pregnancyId===pregnancyId);
 const asked=mayAct&&(data.visitPaidFirst||data.birthPaidFirst);
 if(!asked&&!own.length)return null;
 return <Card id="anc-paid-first" title={lang==="fr"?"Payé avant les soins":"Paid before the care"}>
  {(["ANTENATAL","BIRTH"] as const).map(kind=>{const row=own.find(x=>x.kind===kind)??null;
   return <PaidFirst key={kind+(row?.planId??"")} lang={lang} words={WORDS[kind]} on={mayAct&&(kind==="BIRTH"?data.birthPaidFirst:data.visitPaidFirst)} row={row} busy={busy} mayAct={mayAct}
    onPlan={()=>void send("pregnancies/"+pregnancyId+"/planned-care",kind==="BIRTH"?{kind,birthMode:mode}:{kind})}
    onStart={why=>void send("planned-care/"+row!.planId+"/start",why?{paymentOverrideReason:why}:{})}
    onCancel={reason=>void send("planned-care/"+row!.planId+"/cancellation",{reason})}>
    {kind==="BIRTH"&&<label className="field"><span>{lang==="fr"?"Mode d'accouchement":"Way of birth"}</span><select value={mode} onChange={e=>setMode(e.target.value)}>{MODES.map(([v,en,fr])=><option key={v} value={v}>{lang==="fr"?fr:en}</option>)}</select></label>}
   </PaidFirst>;})}
  <small>{lang==="fr"?"Le travail, les urgences et les patientes hospitalisées n'attendent jamais. Une visite ou une naissance peut toujours être notée.":"Labour, emergencies and admitted patients never wait. A visit or a birth can always be recorded."}</small>
  {notice&&<p role={isPaymentWait(notice)?"status":"alert"}>{notice}</p>}
 </Card>;
}
