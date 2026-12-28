"use client";
import {DateInput} from "./ui/DateInput";
import {uuidV4} from "../lib/uuid";
import {answerCode,sameCommand} from "../lib/answer-lost";
import {unlessLost} from "../lib/clinical/server-message";
import {useRef,useState} from "react";
import {printDocument} from "./print/PrintPreview";
import {sectionsOf} from "./print/print-page";
import {ArrowLeftRight,Check,ClipboardCheck,FileText,ListChecks,PackagePlus,Printer,RotateCw,Save,Send,X} from "lucide-react";
import styles from "../app/workforce/operations/operations.module.css";
import {m22RefusalMessage} from "../lib/stores-stock-class";
import {codeLabel,useT,type TFn} from "./OpsLang";
import actions from "./shared-pickers/actions.module.css";
import {Field,FormActions,FormError,FormSection,InFrontDialog,RequiredNote} from "./dashboards/kit";
import {HeadAction,PanelHead} from "./ui/PanelHead";
import {isWhole,Table,useItems,useRead,whole,type Row} from "./ProcurementExtPanel";
import {useFacilityCodes} from "../lib/settings/use-facility-codes";
import type {Lang} from "../lib/ops-lang/i18n";
import {useIntentCall} from "../lib/operations/use-intent-call";

/**
 * M22 stores controls inside the existing M22 workstation screens (no new route):
 * S01 reorder/expiry reports + lot expiry, S03 printable issue note, S04 bin transfer, S05 count -> variance review ->
 * reason-coded maker-checker adjustment. Every call goes through the signed-session BFF; the server decides authorisation.
 */
type Props={screenId:string;selectedItemId:string|null};
const endpoint="/api/operations/proxy/";
const RESP_INVALID="Response unavailable or invalid.";
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** One call to the operations proxy. A refusal is thrown as an error with the service's code and status. */
async function rawCall<T>(path:string,init?:{method?:"POST";body?:unknown}):Promise<T>{
 // A save whose answer was lost may be saved: it gets a code of its own, and the next press sends the first command again (lib/answer-lost.ts).
 const method=init?.method||"GET",sent=method==="POST"?sameCommand("operations",method,path,init?.body,""):null;
 const refused=(code:string,status?:number)=>{const told=answerCode("operations",method,path,code);sent?.settle(told);return Object.assign(new Error(told),{status});};
 const asked=fetch(endpoint+path,{
  method:init?.method||"GET",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(sent?sent.command.body:init.body)}:{})
 });
 const res=sent?await asked.catch(()=>{throw refused("operations_unavailable");}):await asked;
 let value:unknown;
 try{value=await res.json();}catch{throw sent?refused("operations_unavailable"):new Error(RESP_INVALID);}
 if(!res.ok){
  throw refused(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
 }
 sent?.settle(null);return value as T;
}
function friendly(e:unknown,t:TFn,lang:Lang){return e instanceof Error?(e.message===RESP_INVALID?t("common.responseInvalid"):(m22RefusalMessage(e.message,lang)||codeLabel(t,e.message))):t("common.requestFailed");}
const REASONS=["DAMAGED","EXPIRED_WRITE_OFF","LOST","FOUND","DATA_CORRECTION","COUNT_VARIANCE"];
type Balance={lot:string;bin:string;onHand:number;available:number};
type Note={referenceCode:string;totalQuantity:number;provenance:string;lines:Row[]};
const CONDITIONS=["SERVICEABLE","DAMAGED","EXPIRED","RECALLED","OPENED_OR_USED","QUARANTINE_REVIEW"];
const OUTCOMES=["RESTOCK","DISPOSE","RETURN_TO_SUPPLIER"];
const COPY={
 en:{choose:"Select",lotBin:"Lot and bin",balancesFailed:"Stock balances could not be read.",noBalance:"This item has no stock balance yet.",onHand:"on hand",
  issueLine:"Issue line",returnLine:"Return waiting for a decision",listFailed:"The list could not be read.",none:"Nothing is waiting.",
  openCounts:"Counts waiting for review or adjustment",rejectReview:"Reject count",countToAdjust:"Reviewed count with a variance",custody:"Return condition and custody",
  destination:"Destination",lotRule:"Required"},
 fr:{choose:"Choisir",lotBin:"Lot et casier",balancesFailed:"Les soldes de stock n’ont pas pu être lus.",noBalance:"Cet article n’a pas encore de solde de stock.",onHand:"en stock",
  issueLine:"Ligne de sortie",returnLine:"Retour en attente de décision",listFailed:"La liste n’a pas pu être lue.",none:"Rien n’est en attente.",
  openCounts:"Comptages en attente de revue ou d’ajustement",rejectReview:"Rejeter le comptage",countToAdjust:"Comptage revu présentant un écart",custody:"État et traçabilité du retour",
  destination:"Destination",lotRule:"Obligatoire"},
} as const;
/** The step forms. Each opens in front of its list: from the head of its section when it makes something new (a lot, a transfer, a count), from the
 * row it acts on otherwise (an issue line, a return, a reviewed count). Its fields are emptied when it is saved or given up. */
type StepForm="lot"|"reorder"|"dest"|"transfer"|"custody"|"disposition"|"count"|"adjust";
const STEP_FIELDS:Record<StepForm,string[]>={lot:["lot","expiryDate","supplierRef"],reorder:["reorderPoint","reorderQuantity","maxLevel"],dest:["movementId","unitRef"],
 transfer:["slot","toBin","quantity","referenceCode"],custody:["rMovementId","rUnit","rCond"],disposition:["dMovementId","dOutcome","dRef","dNarrative"],count:["slot","counted"],
 adjust:["countId","reason","narrative"]};
/** The stores controls of the chosen screen. Only the lists of that screen are read. */
export function StoresControlPanel({screenId,selectedItemId}:Props){
 const call=useIntentCall(rawCall);
 const {lang,t}=useT();
 const L=COPY[lang];
 const reasons=useFacilityCodes("/api/operations/proxy/M22/facility-settings","adjustment_reasons",REASONS,lang,c=>codeLabel(t,c));
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [classRows,setClassRows]=useState<Row[]|null>(null);
 const [note,setNote]=useState<Note|null>(null),noteLines=useRef<HTMLDivElement>(null);
 /** The issue note as it stands on the page, with a place to sign for the goods. */
 const printNote=(n:Note)=>printDocument({kind:"document",title:t("stores.stockIssueNote"),number:n.referenceCode,business:true,meta:[[t("stores.total"),n.totalQuantity]],
  sections:[...(noteLines.current?sectionsOf(noteLines.current):[]),{type:"text",text:n.provenance}],signs:[{label:t("stores.receivedBy")}],record:{kind:"STOCK_ISSUE_NOTE",ref:n.referenceCode}},lang==="fr"?"fr":"en");
 const [v,setV]=useState<Record<string,string>>({});
 const val=(k:string)=>v[k]||"";
 const set=(k:string)=>(e:{target:{value:string}})=>setV(o=>({...o,[k]:e.target.value}));
 const on=(screen:string)=>screenId===screen;
 /** The form open in front, and the words of the row it acts on (shown in the title of the dialog). */
 const [front,setFront]=useState<{form:StepForm;about?:string}|null>(null);
 const forget=(form:StepForm)=>setV(o=>Object.fromEntries(Object.entries(o).filter(([k])=>!STEP_FIELDS[form].includes(k))));
 const openFront=(form:StepForm,row?:{field:string;id:string;about:string})=>{
  setNotice("");setError("");
  setV(o=>({...Object.fromEntries(Object.entries(o).filter(([k])=>!STEP_FIELDS[form].includes(k))),...(row?{[row.field]:row.id}:{})}));
  setFront({form,about:row?.about});
 };
 const closeFront=()=>{if(front)forget(front.form);setFront(null);setError("");};
 const isFront=(form:StepForm)=>front?.form===form;
 const titled=(words:string)=>front?.about?words+": "+front.about:words;
 // Each queue is read when its own screen opens; other screens do not call it.
 const reorder=useRead(async()=>on("M22-S01")?call<Row[]>("M22/stores/reports/reorder?limit=100"):[],[screenId]);
 const expiry=useRead(async()=>on("M22-S01")?call<Row[]>("M22/stores/reports/expiry?limit=100"):[],[screenId]);
 const returns=useRead(async()=>on("M22-S04")?call<Row[]>("M22/stores/reports/returns-review?limit=100"):[],[screenId]);
 const counts=useRead(async()=>on("M22-S05")?call<Row[]>("M22/stores/stock-counts?limit=50"):[],[screenId]);
 const pending=useRead(async()=>on("M22-S05")?call<Row[]>("M22/stores/adjustments?state=PENDING&limit=50"):[],[screenId]);
 const balances=useRead(async()=>selectedItemId?call<Balance[]>("M22/items/"+selectedItemId+"/balances"):[],[selectedItemId,screenId]);
 const {names}=useItems(call,"M22");
 const run=async(op:()=>Promise<unknown>,ok:string)=>{
  setBusy(true);setNotice("");setError("");
  // A step saved from a form in front closes that form; a refusal stays inside it, with what was typed.
  try{await op();setNotice(ok);if(front){forget(front.form);setFront(null);}}catch(e){setError(unlessLost((e as Error)?.message,lang,t("stores.notCompleted",{detail:friendly(e,t,lang)})));}finally{setBusy(false);}
 };
 const icon=(Icon:typeof Check)=><Icon size={20} aria-hidden="true"/>;
 const text=(k:string,label:string,required=true,type="text",wide=false)=><Field label={label} lang={lang} required={required} wide={wide}>
  <DateInput name={k} type={type} value={val(k)} onChange={set(k)} maxLength={type==="text"?160:undefined} min={type==="number"?0:undefined} autoComplete="off"/></Field>;
 const pick=(k:string,label:string,options:{value:string;label:string}[],failed=false,emptyHint?:string)=><Field label={label} lang={lang} required wide
   error={failed?L.listFailed:null} hint={!failed&&options.length===0?emptyHint??L.none:undefined}>
  <select name={k} value={val(k)} onChange={set(k)}><option value="">{L.choose}</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>;
 const need=!selectedItemId?<p className={styles.caption}>{t("stores.selectItem")}</p>:null;
 const stock=Array.isArray(balances.data)?balances.data:[];
 const stockOptions=stock.map((b,i)=>({value:String(i),label:b.lot+" · "+b.bin+" · "+L.onHand+" "+b.onHand}));
 const slot=val("slot")===""?undefined:stock[Number(val("slot"))];
 const returnRows=returns.data??[];
 // A return the store has not received yet has no movement: its condition cannot be recorded here.
 const returnOptions=returnRows.filter(r=>r.movementId).map(r=>({value:String(r.movementId),label:[r.referenceCode,names[String(r.itemId)],r.lot,"× "+r.quantity].filter(Boolean).join(" · ")}));
 const countRows=counts.data??[];
 const adjustable=countRows.filter(c=>c.state==="REVIEWED").map(c=>({value:String(c.countId),label:[c.title,c.lot,c.bin,Number(c.variance)>0?"+"+c.variance:c.variance].filter(x=>x!==null&&x!=="").join(" · ")}));
 const currentLevel=(reorder.data??[]).find(r=>r.itemId===selectedItemId);
 const itemName=selectedItemId?names[selectedItemId]:undefined;
 const review=(row:Row,accept:boolean)=>run(async()=>{await call("integrations/M22/stock-counts/"+row.countId+"/review",{method:"POST",body:{accept}});await counts.load();},
  accept?t("stores.countReviewed"):L.rejectReview);
 const decide=(row:Row,accept:boolean)=>run(async()=>{await call("M22/stores/adjustments/"+row.adjustmentId+"/decision",{method:"POST",body:{accept}});await pending.load();await balances.load();},
  accept?t("stores.adjApproved"):t("stores.adjRejected"));
 return <section className={styles.opsPanel} aria-labelledby="stores-controls-heading">
  <h3 id="stores-controls-heading">{t("stores.title")}</h3>
  <p className={styles.caption}>{t("stores.intro")}</p>
  <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>
  {!front&&<FormError message={error}/>}
  {selectedItemId&&balances.failure&&<FormError message={L.balancesFailed}/>}

  {on("M22-S01")&&<>
   {need}
   <PanelHead actions={<>
     <button type="button" className="button-secondary" disabled={busy} onClick={()=>run(async()=>{const a=await reorder.load();const b=await expiry.load();if(!a||!b)throw new Error("read_failed");},t("stores.reportsRefreshed"))}>{icon(RotateCw)}<span>{t("stores.refreshReports")}</span></button>
     <HeadAction label={t("stores.saveReorder")} icon={Save} hook="stores-reorder" disabled={busy||!selectedItemId} onClick={()=>openFront("reorder")}/>
    </>}><h4>{t("stores.reorderWatch")}</h4></PanelHead>
   <Table rows={reorder.data} failure={reorder.failure} reading={reorder.reading} hide={["itemId","version"]} label={t("stores.lblReorder")}/>
   <PanelHead actions={<HeadAction primary label={t("stores.recordLot")} icon={PackagePlus} hook="stores-lot" disabled={busy||!selectedItemId} onClick={()=>openFront("lot")}/>}><h4>{t("stores.expiredAndExpiringLots30")}</h4></PanelHead>
   <Table rows={expiry.data} failure={expiry.failure} reading={expiry.reading} hide={["itemId"]} label={t("stores.lblExpiry")}/>
   <PanelHead actions={<button type="button" className="button-secondary" disabled={busy} onClick={()=>run(async()=>{
     const rows=await call<Record<string,unknown>[]>("M22/stores/reports/classification-review?limit=100");
     setClassRows(rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,x])=>[k,Array.isArray(x)?x.join(", "):x]))) as Row[]);
    },t("stores.classificationReviewLoaded"))}>{icon(ListChecks)}<span>{t("stores.loadReviewQueue")}</span></button>}>
    <h4>{t("stores.classificationReviewQueue")}</h4>
    <p className={styles.caption}>{t("stores.classificationReviewNote")}</p>
   </PanelHead>
   {classRows&&<Table rows={classRows} names={names} label={t("stores.classificationReviewQueue")}/>}
   <InFrontDialog open={isFront("lot")&&!!selectedItemId} onClose={closeFront} title={t("stores.recordLot")} description={itemName} icon={PackagePlus} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{await call("M22/stores/items/"+selectedItemId+"/lots",{method:"POST",
       body:{lot:val("lot").trim(),expiryDate:val("expiryDate")||null,supplierRef:val("supplierRef").trim()||null}});await expiry.load();},t("stores.lotRecorded"));}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t("stores.lotExpiry")} columns={2}>
      {text("lot",t("stores.lot"))}{text("expiryDate",t("stores.expiryDate"),false,"date")}{text("supplierRef",t("stores.supplierRef"),false)}
     </FormSection>
     <FormActions primary={t("stores.recordLot")} icon={icon(PackagePlus)} busy={busy} disabled={!val("lot").trim()}/>
    </form>
   </InFrontDialog>
   <InFrontDialog open={isFront("reorder")&&!!selectedItemId} onClose={closeFront} title={t("stores.saveReorder")} description={itemName} icon={Save} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{await call("M22/stores/items/"+selectedItemId+"/reorder-level",{method:"POST",
       body:{reorderPoint:whole(val("reorderPoint")),reorderQuantity:whole(val("reorderQuantity")),
        maxLevel:val("maxLevel")?whole(val("maxLevel")):null,expectedVersion:currentLevel?Number(currentLevel.version):null}});await reorder.load();},t("stores.reorderSaved"));}}>
     <FormSection legend={t("stores.reorderLevel")} columns={2}>
      {text("reorderPoint",t("stores.reorderPoint"),true,"number")}{text("reorderQuantity",t("stores.reorderQty"),true,"number")}
      {text("maxLevel",t("stores.maxLevel"),false,"number")}
     </FormSection>
     <FormActions primary={t("stores.saveReorder")} icon={icon(Save)} busy={busy}
      disabled={!reorder.data||!isWhole(val("reorderPoint"))||!isWhole(val("reorderQuantity"))||(!!val("maxLevel")&&!isWhole(val("maxLevel")))}/>
    </form>
   </InFrontDialog>
  </>}

  {on("M22-S03")&&<>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!val("issueRef").trim())return;run(async()=>{
     setNote(null);setNote(await call<Note>("M22/stores/issue-notes/"+encodeURIComponent(val("issueRef").trim())));},t("stores.noteLoaded"));}}>
    <FormSection legend={t("stores.stockIssueNote")}>{text("issueRef",t("stores.issueRef"))}</FormSection>
    <FormActions primary={t("stores.loadNote")} icon={icon(FileText)} busy={busy} disabled={!val("issueRef").trim()}/>
   </form>
   {note&&<div aria-label={t("stores.lblIssueNote")}>
    <PanelHead actions={<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>printNote(note)}>{icon(Printer)}<span>{t("stores.printNote")}</span></button>}>
     <p><strong>{t("stores.reference")}</strong> {note.referenceCode} · <strong>{t("stores.total")}</strong> {note.totalQuantity}</p>
    </PanelHead>
    {/* The destination of a line is recorded from that line; a column of buttons is left off the printed note. */}
    <div ref={noteLines}><Table rows={note.lines} hide={["movementId","itemId","issuedBy"]} label={t("stores.lblNoteLines")}
     action={l=>!l.destinationUnit&&l.movementId?<button type="button" className={actions.secondary} aria-haspopup="dialog" data-row-action="dest" disabled={busy}
      onClick={()=>openFront("dest",{field:"movementId",id:String(l.movementId),about:[l.title,l.lot,l.bin,"× "+l.quantity].filter(Boolean).join(" · ")})}>{icon(Save)} {t("stores.recordDest")}</button>:null}/></div>
    <p className={styles.caption}>{note.provenance}</p>
    <InFrontDialog open={isFront("dest")} onClose={closeFront} title={titled(t("stores.recordDest"))} icon={Save} lang={lang} busy={busy}>
     <FormError message={error}/>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{await call("M22/stores/movements/"+val("movementId")+"/custody",{method:"POST",
        body:{unitRef:val("unitRef").trim(),conditionCode:null,note:null,commandId:uuidV4()}});
        // Recorded once the service confirmed it; a failed re-read of the note is reported apart, so the step is not repeated.
        try{setNote(await call<Note>("M22/stores/issue-notes/"+encodeURIComponent(note.referenceCode)));}catch{setError(L.listFailed);}},t("stores.destRecorded"));}}>
      <input type="hidden" name="movementId" value={val("movementId")}/>
      <FormSection legend={t("stores.recordDestinationUnit")} columns={2}>
       {text("unitRef",t("stores.destUnit"))}
      </FormSection>
      <FormActions primary={t("stores.recordDest")} icon={icon(Save)} busy={busy} disabled={!val("movementId")||!val("unitRef").trim()}/>
     </form>
    </InFrontDialog>
   </div>}
  </>}

  {on("M22-S04")&&<>
   {need}
   <PanelHead actions={<HeadAction primary label={t("stores.recordTransfer")} icon={ArrowLeftRight} hook="stores-transfer" disabled={busy||!selectedItemId} onClick={()=>openFront("transfer")}/>}><h4>{t("stores.binTransfer")}</h4></PanelHead>
   <PanelHead actions={<button type="button" className="button-secondary" disabled={busy} onClick={()=>run(async()=>{if(!await returns.load())throw new Error("read_failed");},t("stores.returnsLoaded"))}>{icon(ListChecks)}<span>{t("stores.listReturns")}</span></button>}>
    <h4>{t("stores.returnConditionAndCustody")}</h4>
   </PanelHead>
   {/* A return the store has not received yet has no movement: nothing can be recorded for it here. */}
   <Table rows={returns.data} failure={returns.failure} reading={returns.reading} names={names} hide={["movementId"]} label={t("stores.lblReturnsReview")}
    action={r=>{const about=returnOptions.find(o=>o.value===String(r.movementId))?.label;return r.movementId&&about?<div className={styles.opsActions}>
     <button type="button" className={actions.secondary} aria-haspopup="dialog" data-row-action="custody" disabled={busy} onClick={()=>openFront("custody",{field:"rMovementId",id:String(r.movementId),about})}>{icon(Save)} {t("stores.recordReturnCond")}</button>
     <button type="button" className={actions.secondary} aria-haspopup="dialog" data-row-action="disposition" disabled={busy} onClick={()=>openFront("disposition",{field:"dMovementId",id:String(r.movementId),about})}>{icon(Check)} {t("stores.recordDisposition")}</button></div>:null;}}/>
   <InFrontDialog open={isFront("transfer")&&!!selectedItemId} onClose={closeFront} title={t("stores.recordTransfer")} description={itemName} icon={ArrowLeftRight} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!slot)return;run(async()=>{await call("M22/stores/items/"+selectedItemId+"/transfers",{method:"POST",
       body:{lot:slot.lot,fromBin:slot.bin,toBin:val("toBin").trim(),quantity:whole(val("quantity")),referenceCode:val("referenceCode").trim(),commandId:uuidV4()}});
       await balances.load();},t("stores.transferRecorded"));}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t("stores.binTransfer")} columns={2}>
      {pick("slot",L.lotBin,stockOptions,!!balances.failure,L.noBalance)}{text("toBin",t("stores.toBin"))}{text("quantity",t("stores.quantity"),true,"number")}{text("referenceCode",t("stores.reference2"))}
     </FormSection>
     <FormActions primary={t("stores.recordTransfer")} icon={icon(ArrowLeftRight)} busy={busy}
      disabled={!selectedItemId||!slot||!val("toBin").trim()||!(Number(val("quantity"))>0)||!val("referenceCode").trim()}/>
    </form>
   </InFrontDialog>
   <InFrontDialog open={isFront("custody")} onClose={closeFront} title={titled(t("stores.recordReturnCond"))} icon={Save} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{await call("M22/stores/movements/"+val("rMovementId")+"/custody",{method:"POST",
       body:{unitRef:val("rUnit").trim(),conditionCode:val("rCond"),note:null,commandId:uuidV4()}});await returns.load();},t("stores.returnCondRecorded"));}}>
     <input type="hidden" name="rMovementId" value={val("rMovementId")}/>
     <FormSection legend={L.custody} columns={2}>
      {text("rUnit",t("stores.returningUnit"))}
      {pick("rCond",t("stores.condition"),CONDITIONS.map(c=>({value:c,label:codeLabel(t,c)})))}
     </FormSection>
     <FormActions primary={t("stores.recordReturnCond")} icon={icon(Save)} busy={busy} disabled={!val("rMovementId")||!val("rUnit").trim()||!val("rCond")}/>
    </form>
   </InFrontDialog>
   <InFrontDialog open={isFront("disposition")} onClose={closeFront} title={titled(t("stores.recordDisposition"))} icon={Check} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
      await call("M22/stores/returns/"+val("dMovementId")+"/disposition",{method:"POST",
       body:{outcome:val("dOutcome"),referenceCode:val("dRef").trim(),narrative:val("dNarrative"),commandId:uuidV4()}});
      await returns.load();await balances.load();},t("stores.dispositionRecorded"));}}>
     <input type="hidden" name="dMovementId" value={val("dMovementId")}/>
     <FormSection legend={t("stores.dispositionTitle")} columns={2} note={t("stores.dispositionNote")}>
      {pick("dOutcome",t("stores.dispositionOutcome"),OUTCOMES.map(c=>({value:c,label:codeLabel(t,c)})))}
      {text("dRef",t("stores.reference2"))}{text("dNarrative",t("stores.narrative"),true,"text",true)}
     </FormSection>
     <FormActions primary={t("stores.recordDisposition")} icon={icon(Check)} busy={busy} disabled={!val("dMovementId")||!val("dOutcome")||!val("dRef").trim()||val("dNarrative").trim().length<5}/>
    </form>
   </InFrontDialog>
  </>}

  {on("M22-S05")&&<>
   {need}
   <PanelHead actions={<HeadAction primary label={t("stores.captureCount")} icon={ClipboardCheck} hook="stores-count" disabled={busy||!selectedItemId} onClick={()=>openFront("count")}/>}><h4>{t("stores.step1")}</h4></PanelHead>
   <PanelHead actions={<button type="button" className="button-secondary" disabled={busy} onClick={()=>run(async()=>{if(!await counts.load())throw new Error("read_failed");},t("stores.pendingRefreshed"))}>{icon(RotateCw)}<span>{t("common.refresh")}</span></button>}>
    <h4>{t("stores.step2")}</h4>
    <p className={styles.caption}>{L.openCounts}</p>
   </PanelHead>
   {/* Step 3 starts from the reviewed count it adjusts. */}
   <Table rows={counts.data} failure={counts.failure} reading={counts.reading} hide={["countId","itemId"]} label={L.openCounts}
    action={row=>row.state==="PENDING"?<div className={styles.opsActions}>
     <button type="button" className={actions.secondary} disabled={busy} onClick={()=>review(row,true)}>{icon(Check)} {t("stores.acceptReview")}</button>
     <button type="button" className={actions.secondary} disabled={busy} onClick={()=>review(row,false)}>{icon(X)} {L.rejectReview}</button></div>
     :row.state==="REVIEWED"?<button type="button" className={actions.secondary} aria-haspopup="dialog" data-row-action="adjust" disabled={busy}
      onClick={()=>openFront("adjust",{field:"countId",id:String(row.countId),about:adjustable.find(o=>o.value===String(row.countId))?.label??""})}>{icon(Send)} {t("stores.requestAdj")}</button>:null}/>
   <h4>{t("stores.step4")}</h4>
   <Table rows={pending.data} failure={pending.failure} reading={pending.reading} names={names} hide={["adjustmentId","countId","requestedBy","reviewedBy","reviewedAt","stockVersion"]} label={t("stores.lblPending")}
    action={row=><div className={styles.opsActions}>
     <button type="button" className={actions.secondary} disabled={busy} onClick={()=>decide(row,true)}>{icon(Check)} {t("stores.approveAdj")}</button>
     <button type="button" className={actions.secondary} disabled={busy} onClick={()=>decide(row,false)}>{icon(X)} {t("stores.rejectAdj")}</button></div>}/>
   <InFrontDialog open={isFront("count")&&!!selectedItemId} onClose={closeFront} title={t("stores.captureCount")} description={itemName} icon={ClipboardCheck} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!slot)return;run(async()=>{
      await call("integrations/M22/stock-counts/"+selectedItemId,{method:"POST",
       body:{lot:slot.lot,bin:slot.bin,countedOnHand:whole(val("counted")),commandId:uuidV4()}});
      await counts.load();},t("stores.countCaptured"));}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t("stores.step1")} columns={2}>
      {pick("slot",L.lotBin,stockOptions,!!balances.failure,L.noBalance)}{text("counted",t("stores.counted"),true,"number")}
     </FormSection>
     <FormActions primary={t("stores.captureCount")} icon={icon(ClipboardCheck)} busy={busy} disabled={!selectedItemId||!slot||!isWhole(val("counted"))}/>
    </form>
   </InFrontDialog>
   <InFrontDialog open={isFront("adjust")} onClose={closeFront} title={titled(t("stores.requestAdj"))} icon={Send} lang={lang} busy={busy}>
    <FormError message={error}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();run(async()=>{
       await call("M22/stores/stock-counts/"+val("countId")+"/adjustment",{method:"POST",body:{reasonCode:val("reason"),narrative:val("narrative"),commandId:uuidV4()}});
       await counts.load();await pending.load();},t("stores.adjRequested"));}}>
     <input type="hidden" name="countId" value={val("countId")}/>
     <FormSection legend={t("stores.step3")} columns={2}>
      {pick("reason",t("stores.reason"),reasons.map(r=>({value:r.code,label:r.label})))}
      {text("narrative",t("stores.narrative"),true,"text",true)}
     </FormSection>
     <FormActions primary={t("stores.requestAdj")} icon={icon(Send)} busy={busy} disabled={!val("countId")||!val("reason")||val("narrative").trim().length<5}/>
    </form>
   </InFrontDialog>
  </>}
 </section>;
}
