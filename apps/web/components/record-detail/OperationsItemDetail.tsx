"use client";
/**
 * One operations record: a maintenance work order (M23) or a stock item (M22), read through /api/operations/proxy/{module}/items/{id},
 * with its linked records and history (/details) and, for a stock item, its balances by lot and bin. Field names come from the
 * same operations wording as the workbench; a stored reference to another record is never shown as an identifier.
 * Transitions and stock movements stay on the existing workbench.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {Dw7} from "../drawn/Dw7";
import {useCallback} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "./drawn-kit";
import {codeLabel,columnLabel,type TFn} from "../OpsLang";
import {hasKey,lookup,type Key} from "../../lib/ops-lang/i18n";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {validRecordId} from "./detail-routes.mjs";
import {stockClassName} from "../stock-office/StockOfficeShared";
import {Facts,RecordPage,detailCss,readJson,rows,s,useDetailText,usePart,useRecord,useWhen,useWho,Related,type Read,type Row} from "./RecordDetail";

type Kind="workOrder"|"stockItem";
const SPEC:Record<Kind,{module:"M23"|"M22";recordType:string;list:string}>={
 workOrder:{module:"M23",recordType:"WORK_ORDER",list:"M23-S03"},
 stockItem:{module:"M22",recordType:"STOCK_ITEM",list:"M22-S01"},
};
const TEXT={
 en:{workOrder:"Maintenance work order",stockItem:"Stock item",linked:"Linked record",balances:"Stock by lot and bin",lot:"Lot",bin:"Bin",onHand:"On hand",reserved:"Reserved",held:"Held",available:"Available",
  noBalances:"No stock is recorded for this item.",createdBy:"Created by",lastActor:"Last changed by",kind:"Kind"},
 fr:{workOrder:"Ordre de maintenance",stockItem:"Article en stock",linked:"Enregistrement lié",balances:"Stock par lot et emplacement",lot:"Lot",bin:"Emplacement",onHand:"En stock",reserved:"Réservé",held:"Bloqué",available:"Disponible",
  noBalances:"Aucun stock n’est enregistré pour cet article.",createdBy:"Créé par",lastActor:"Dernière modification par",kind:"Type"},
};
const PEOPLE=/(technician|requestedBy|staff|actor|by)(Ref|Id)?$/i;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** One record of an operations module (purchase, stock item, equipment and so on), with stock balances for a stock item. */
export function OperationsItemDetail({kind,itemId}:{kind:Kind;itemId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang],spec=SPEC[kind];
 const t:TFn=(k,vars)=>lookup(lang,k,vars).text;
 const when=useWhen(),who=useWho();
 const base="/api/operations/proxy/"+spec.module+"/items/";
 const load=useCallback(async(id:string):Promise<Read<Row>>=>{
  const r=await readJson<Row>(base+id);
  // A record of another kind under the same reference is not this page's record.
  return r.ok&&(s(r.data.id).toLowerCase()!==id||r.data.recordType!==spec.recordType)?{ok:false,failure:"notfound"}:r;
 },[base,spec.recordType]);
 const {state,reload}=useRecord(itemId,load);
 const ready=state.kind==="ready";
 const details=usePart(ready,useCallback(()=>readJson<Row>(base+itemId+"/details"),[base,itemId]));
 const balances=usePart(ready&&kind==="stockItem",useCallback(()=>readJson<Row[]>(base+itemId+"/balances"),[base,itemId]));
 const item=ready?state.data:null;
 const fields=item?.fields&&typeof item.fields==="object"?item.fields as Row:{};
 const fieldLabel=(key:string)=>{const k="wbf."+spec.module+"."+key;return hasKey(k)?t(k as Key):columnLabel(t,key);};
 const show=(key:string,value:unknown)=>{
  const text=s(value);
  if(!text)return "";
  if(validRecordId(text))return PEOPLE.test(key)?who(text):x.linked;
  if(ISO.test(text))return when(text);
  // The class of a stock item by its name, not its code.
  if(key==="stockClass")return stockClassName(text,lang);
  return text;
 };
 const detailRows=details.kind==="ready"?rows(details.data.rows):[];
 const balanceRows=balances.kind==="ready"?rows(balances.data):[];
 return <RecordPage kind={kind} wrap={Dw7} title={x[kind]} lead={item?s(fields.title)||undefined:undefined} state={state} onRetry={()=>void reload()}>
  {item&&<>
   <Facts facts={[
    {label:d.status,value:<Badge tone="info">{codeLabel(t,s(item.status))}</Badge>},
    {label:x.kind,value:codeLabel(t,s(item.recordType))},
    {label:d.version,value:s(item.version)},
    {label:x.createdBy,value:item.createdBy?who(item.createdBy):""},
    {label:x.lastActor,value:item.lastActor?who(item.lastActor):""},
    ...Object.entries(fields).map(([key,value])=>({label:fieldLabel(key),value:show(key,value)})),
   ]}/>
   {kind==="stockItem"&&<Panel title={x.balances}>
    {balances.kind==="loading"?<StateMessage kind="loading" message={d.loading} lang={lang}/>
     :balances.kind==="failed"?<StateMessage kind="unavailable" message={d.sectionFailed} lang={lang}/>
     :balanceRows.length?<WorklistTable caption={x.balances} rows={balanceRows} rowKey={b=>s(b.lot)+"|"+s(b.bin)} columns={[
      {key:"lot",label:x.lot,render:b=>s(b.lot)||"—"},
      {key:"bin",label:x.bin,render:b=>s(b.bin)||"—"},
      {key:"onHand",label:x.onHand,numeric:true,render:b=>s(b.onHand)},
      {key:"reserved",label:x.reserved,numeric:true,render:b=>s(b.reserved)},
      {key:"held",label:x.held,numeric:true,render:b=>s(b.held)},
      {key:"available",label:x.available,numeric:true,render:b=>s(b.available)}]}/>
     :<StateMessage kind="empty" message={x.noBalances} lang={lang}/>}
   </Panel>}
   <Panel title={t("wb.domainTitle")}>
    {details.kind==="loading"?<StateMessage kind="loading" message={d.loading} lang={lang}/>
     :details.kind==="failed"?<StateMessage kind="unavailable" message={d.sectionFailed} lang={lang}/>
     :detailRows.length?<div className={detailCss.stack}>{detailRows.map((row,i)=><section key={i} aria-label={t("wb.recordN",{n:i+1})}>
      <h3>{t("wb.recordN",{n:i+1})}</h3>
      <dl className={detailCss.facts}>{Object.entries(row).map(([key,value])=><div key={key}><dt>{columnLabel(t,key)}</dt><dd>{show(key,value)||<span className={detailCss.empty}>{d.notRecorded}</span>}</dd></div>)}</dl>
     </section>)}</div>
     :<StateMessage kind="empty" message={t("wb.noProjection")} lang={lang}/>}
   </Panel>
   <Related links={[{href:screenPath(spec.list),label:screenLabel(spec.list,lang)}]}/>
  </>}
 </RecordPage>;
}
