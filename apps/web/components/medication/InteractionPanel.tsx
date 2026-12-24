"use client";
/**
 * Drug-drug interaction screening of one prescription, shared by the prescriber (before authorizing) and the pharmacist
 * (before asking for release). The interaction pairs come only from the hospital's approved interaction list; this panel
 * never suggests one. With no approved list it says so plainly and asks the person to acknowledge that nothing was checked.
 */
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useRef,useState} from "react";
import {ClipboardCheck,RotateCw} from "lucide-react";
import {medicationCall} from "../../lib/medication/client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {Badge,StateMessage} from "../dashboards/kit/Kit";
import {CheckField,Field as KitField} from "../dashboards/kit/Form";
import {dict,label,refusalText,type Lang} from "./medication-i18n";
import actions from "../shared-pickers/actions.module.css";

/** The words the service accepts for "not configured, nothing was checked, acknowledged" (same value as the BFF's INTERACTION_ACK; the BFF module is server-only). */
export const INTERACTION_ACK="SCREENING_NOT_CONFIGURED";
export type InteractionFinding={code:string;severity:string;action:string;with:{orderId:string;medication:string}[]};
export type InteractionScreen={orderId:string;orderVersion:number;orderStatus:string;status:"NOT_CONFIGURED"|"CLEAR"|"FINDINGS";contentVersion:number|null;findings:InteractionFinding[];
 overrideReasonCodes:string[];blocked:boolean;overrideRequired:boolean;acknowledgementRequired:boolean;
 pharmacyReview:{status:string;contentVersion:number|null;overrideReasonCode:string|null;reviewedBy:string;reviewedAt:string}|null;ruleOverrideReasonCodes?:string[]};
/** What the person has decided in the panel; sent with authorize or with the pharmacy review. */
export type InteractionChoice={acknowledgement?:string;overrideReasonCode?:string;ready:boolean};

const T={
 retry:{en:"Try again",fr:"Réessayer"},
 loading:{en:"Checking drug interactions…",fr:"Recherche des interactions…"},
 ackRequired:{en:"Tick the acknowledgement before continuing.",fr:"Cochez la confirmation avant de continuer."},
 pickReason:{en:"Choose an override reason before continuing.",fr:"Choisissez un motif de dérogation avant de continuer."},
 blocked:{en:"An interaction in the approved list stops this prescription. It cannot be authorized or released.",fr:"Une interaction de la liste approuvée arrête cette prescription. Elle ne peut être ni autorisée ni délivrée."},
 reviewedOn:{en:"Reviewed",fr:"Revue le"},
 selectOne:{en:"Choose…",fr:"Choisir…"},
} as const;

/** `embedded`: the surrounding form records the review itself (the one-action Dispense form), so the panel shows no button of its own. */
export function InteractionPanel({orderId,orderVersion,lang,mode,onChoice,onReviewed,onScreen,embedded}:{orderId:string;orderVersion:number;lang:Lang;mode:"prescribe"|"pharmacy";onChoice:(c:InteractionChoice)=>void;onReviewed?:()=>void;onScreen?:(s:InteractionScreen|null)=>void;embedded?:boolean}){
 const t=(k:keyof typeof dict.en)=>dict[lang][k];
 const [screen,setScreen]=useState<InteractionScreen|null>(null);
 const [state,setState]=useState<"loading"|"ok"|"failed">("loading");
 const [failCode,setFailCode]=useState("");
 const [ack,setAck]=useState(false);const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState("");const [err,setErr]=useState("");
 // One command id per review intent, reused when the same review is retried after a lost response.
 const pending=useRef<Record<string,string>>({});
 const load=useCallback(async()=>{
  setState("loading");setErr("");
  const r=await medicationCall<InteractionScreen>("GET","interactionScreen/"+orderId);
  if(r.ok){setScreen(r.data);setState("ok");onScreen?.(r.data);}else{setScreen(null);setFailCode(r.error);setState("failed");onScreen?.(null);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[orderId]);
 useEffect(()=>{setAck(false);setReason("");setMsg("");void load();},[load,orderVersion]);
 useEffect(()=>{
  if(!screen||state!=="ok"){onChoice({ready:false});return;}
  if(screen.blocked){onChoice({ready:false});return;}
  if(screen.acknowledgementRequired){onChoice(ack?{acknowledgement:INTERACTION_ACK,ready:true}:{ready:false});return;}
  if(screen.overrideRequired){onChoice(reason?{overrideReasonCode:reason,ready:true}:{ready:false});return;}
  onChoice({ready:true});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[screen,state,ack,reason]);
 /** Records that the prescriber saw the interactions of this order version. An acknowledgement or an override reason is required when the service asks
  * for one, so a warning cannot be passed in silence. */
 const review=async()=>{
  if(!screen)return;
  const body:Record<string,unknown>={ifVersion:screen.orderVersion};
  if(screen.acknowledgementRequired){if(!ack){setErr(T.ackRequired[lang]);return;}body.acknowledgement=INTERACTION_ACK;}
  if(screen.overrideRequired){if(!reason){setErr(T.pickReason[lang]);return;}body.overrideReasonCode=reason;}
  const key="ixr-"+orderId+"-"+screen.orderVersion+"-"+(body.acknowledgement?"ack":"")+(reason||"");
  const commandId=pending.current[key]??(pending.current[key]=uuidV4());
  setBusy(true);setErr("");setMsg("");
  try{
   const r=await medicationCall<unknown>("POST","interactionReview/"+orderId,{commandId,...body});
   if(r.ok){delete pending.current[key];setMsg(t("ixReviewed"));await load();onReviewed?.();}
   else{if(r.status!==0&&r.status!==503)delete pending.current[key];setErr(refusalText(lang,r.error,serverMessage));}
  }finally{setBusy(false);}
 };
 const retry=<button className={actions.secondary} type="button" onClick={()=>void load()}><RotateCw aria-hidden="true"/>{T.retry[lang]}</button>;
 const v=(s:string)=>s.replace("{v}",String(screen?.contentVersion??""));
 return <section aria-labelledby={"ix-h-"+mode} className="form-stack">
  <h3 id={"ix-h-"+mode}>{t("ixHeading")}</h3>
  {state==="loading"&&<StateMessage kind="loading" message={T.loading[lang]}/>}
  {state==="failed"&&<StateMessage kind="error" message={t("ixLoadFailed")+" "+refusalText(lang,failCode,serverMessage)} action={retry}/>}
  {screen&&state==="ok"&&<>
   {screen.status==="NOT_CONFIGURED"&&<div role="alert">
    <p><Badge tone="warning">{t("ixNotConfigured")}</Badge></p>
    <p>{t("ixNotConfiguredBody")}</p>
    <CheckField id={"ix-ack-"+mode} lang={lang} label={t("ixAck")} checked={ack} onChange={setAck}/>
   </div>}
   {screen.status==="CLEAR"&&<p role="status">{v(t("ixClear"))}</p>}
   {screen.status==="FINDINGS"&&<>
    <p>{v(t("ixFound"))}</p>
    <ul>{screen.findings.map((f,i)=><li key={i} style={{overflowWrap:"anywhere"}}>
     <Badge tone={f.action==="INFORM"?"warning":"urgent"}>{label(lang,"sev",f.severity)}</Badge>{" "}
     {stateLabel(f.code,lang)} · {label(lang,"ixa",f.action)}
     {f.with.length>0&&<> · {t("ixWith")} {f.with.map(w=>w.medication).join(", ")}</>}
    </li>)}</ul>
    {screen.blocked&&<StateMessage kind="error" message={T.blocked[lang]}/>}
    {!screen.blocked&&screen.overrideRequired&&(screen.overrideReasonCodes.length===0
     ?<StateMessage kind="unavailable" message={t("overrideNone")}/>
     :<KitField label={t("ixOverride")} lang={lang} required><select id={"ix-ov-"+mode} value={reason} onChange={e=>setReason(e.target.value)}>
       <option value="">{T.selectOne[lang]}</option>
       {screen.overrideReasonCodes.map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}
      </select></KitField>)}
   </>}
   {mode==="pharmacy"&&screen.status!=="CLEAR"&&!screen.blocked&&<>
    {screen.pharmacyReview
     ?<p role="status">{t("ixReviewed")} · {T.reviewedOn[lang]} <time dateTime={screen.pharmacyReview.reviewedAt}>{showTime(screen.pharmacyReview.reviewedAt)}</time>{screen.pharmacyReview.overrideReasonCode?" · "+stateLabel(screen.pharmacyReview.overrideReasonCode,lang):""}</p>
     :<p>{t("ixNoReview")}</p>}
    {!embedded&&<div><button className="button" type="button" disabled={busy||screen.orderStatus!=="AUTHORIZED"} onClick={()=>void review()}><ClipboardCheck aria-hidden="true"/>{t("ixReview")}</button></div>}
   </>}
  </>}
  {err&&<p role="alert">{err}</p>}
  {msg&&<p role="status">{msg}</p>}
 </section>;
}
