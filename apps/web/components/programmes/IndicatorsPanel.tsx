"use client";
import {Calculator,FilePlus2,RefreshCw,Save} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import styles from "../offline/offline.module.css";
import {InFrontDisclosure,StateMessage} from "../dashboards/kit";
import {call as m28,type Result as M28Result} from "../../lib/analytics/client";
import {errorText} from "../../lib/programmes/pages";
import {Decide,Loaded,Pick,Table,Text,s,useCommand,useData,type Ctx,type Row} from "./ExchangeWorkspace";
const L=(c:Ctx,en:string,fr:string)=>c.lang==="fr"?fr:en;

/**
 * Programme indicators of MAL-F-P01, UHC-F-P12 and FIN-F-P13. Definitions are drafted and activated by two people in programmes-core and ship empty;
 * values are computed and read in M28 for ACTIVE definitions only. Without an ACTIVE definition the page shows no number and says why.
 */
type Page="MAL-F-P01"|"UHC-F-P12"|"FIN-F-P13";
type Defs={items:Row[];bases:{basis:string;kind:string;filter:string|null}[];configured:boolean;blockedBy:string|null};
type M28Values={items:(Row&{values:Row[]})[];state:string};
const UNIT_OF:Record<string,string>={COUNT:"COUNT",AMOUNT:"AMOUNT"};

function useM28(page:Page,tick:number){
 const [r,setR]=useState<M28Result<M28Values>|null>(null);
 useEffect(()=>{let live=true;setR(null);void m28<M28Values>("GET","programme-indicators",{query:{pageId:page}}).then(x=>{if(live)setR(x);});return()=>{live=false;};},[page,tick]);
 return r;
}
const STATE:Record<string,[string,string]>={OK:["Computed","Calculé"],INCOMPLETE:["Incomplete","Incomplet"],SUPPRESSED:["Hidden: too few to show","Masqué : trop peu pour être affiché"],
 NO_DATA:["Unknown","Inconnu"],NOT_COMPUTED:["Not computed yet","Pas encore calculé"]};
function shown(c:Ctx,unit:unknown,v:Row){
 if(v.value===null||v.value===undefined)return L(c,...(STATE[String(v.state)]??[String(v.state),String(v.state)]));
 const n=Number(v.value);
 if(unit==="PERCENT")return n.toLocaleString(c.lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:1})+" %";
 if(unit==="AMOUNT")return n.toLocaleString(c.lang==="fr"?"fr-FR":"en-GB")+" "+s(v.currency)+" "+L(c,"(minor units)","(unités mineures)");
 return n.toLocaleString(c.lang==="fr"?"fr-FR":"en-GB");
}

/** Values from M28 for the ACTIVE definitions; a person with the M28 compute permission refreshes one period. */
function Values({c,page}:{c:Ctx;page:Page}){
 const [tick,setTick]=useState(0);const reload=useCallback(()=>setTick(t=>t+1),[]);
 const r=useM28(page,tick);
 const [from,setFrom]=useState(""),[to,setTo]=useState("");const [busy,setBusy]=useState(false);const [msg,setMsg]=useState<string|null>(null);
 const compute=async(id:string)=>{
  setBusy(true);setMsg(null);
  const x=await m28<Row>("POST",`programme-indicators/${id}/values`,{body:{periodStart:from,periodEnd:to}});
  setBusy(false);setMsg(x.ok?L(c,"Computed.","Calculé."):errorText(c.lang,x.code));reload();
 };
 if(!r)return <StateMessage kind="loading" message={c.w("loading")}/>;
 if(!r.ok)return <div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true">{L(c,"Indicator values cannot be read from analytics","Les valeurs des indicateurs ne peuvent pas être lues dans les analyses")}. {errorText(c.lang,r.code)}</div>;
 if(r.data.state==="NO_APPROVED_DEFINITION")return <div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true">
  {L(c,"No indicator definition is approved for this page, so no number is shown.","Aucune définition d'indicateur n'est approuvée pour cette page, aucun chiffre n'est donc affiché.")}</div>;
 return <section className={styles.panel}><h2>{L(c,"Indicators","Indicateurs")}</h2>
  <div className={styles.formGrid}>
   <Text id={"iv-from-"+page} label={L(c,"Period start","Début de période")} value={from} set={setFrom} type="date"/>
   <Text id={"iv-to-"+page} label={L(c,"Period end","Fin de période")} value={to} set={setTo} type="date"/></div>
  {r.data.items.map(d=><div key={String(d.id)} className={styles.panel}>
   <h3>{c.lang==="fr"?s(d.nameFr):s(d.nameEn)} <span className={styles.hint}>{s(d.indicatorKey)} · r{s(d.revision)}</span></h3>
   {d.values.length===0?<p role="status">{L(c,...STATE.NOT_COMPUTED)}</p>:<Table c={c} rows={d.values.map(v=>({...v,shown:shown(c,d.unit,v)}))}
    cols={[["periodStart","From","Du"],["periodEnd","To","Au"],["shown","Value","Valeur"],["state","State","État"],["gaps","Gaps","Lacunes"],["minCellApplied","Minimum shown","Minimum affiché"],["computedAt","Computed","Calculé"]]}/>}
   <div className={styles.actions}><button type="button" className="button-primary" disabled={busy||!from||!to} onClick={()=>void compute(String(d.id))}><Calculator aria-hidden="true"/>{L(c,"Compute this period","Calculer cette période")}</button></div>
  </div>)}
  {msg&&<p role="status">{msg}</p>}
 </section>;
}

/** Drafts and decisions of the definitions. Nothing is proposed by Medicuria; the bases list only says what can be counted. */
function Definitions({c,page}:{c:Ctx;page:Page}){
 const {r,reload}=useData<Defs>("indicators?page="+page);
 const [f,setF]=useState<Record<string,string>>({unit:"COUNT"});const cmd=useCommand(c,reload);
 return <section className={styles.panel}><h2>{L(c,"Indicator definitions","Définitions des indicateurs")}</h2>
  <Loaded c={c} r={r} reload={reload}>{d=>{
   const bases=d.bases.filter(b=>f.unit==="PERCENT"||b.kind===UNIT_OF[f.unit??"COUNT"]).map(b=>b.basis);
   return <>
    <Table c={c} rows={d.items} cols={[["indicatorKey","Key","Clé"],["revision","Revision","Révision"],[c.lang==="fr"?"nameFr":"nameEn","Name","Nom"],["unit","Unit","Unité"],
     ["numeratorBasis","Counted","Compté"],["numeratorFilter","Filter","Filtre"],["denominatorBasis","Out of","Sur"],["minCell","Minimum","Minimum"],["approvalRef","Approval","Approbation"],["status","Status","Statut"]]}
     action={x=>x.status==="DRAFT"?<Decide c={c} path={`indicators/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>
      :x.status==="ACTIVE"?<Decide c={c} path={`indicators/${x.id}/retire`} version={x.version} after={reload} buttons={[{label:L(c,"Withdraw","Retirer"),body:{},danger:true}]}/>:null}/>
    <InFrontDisclosure label={c.w("newDraft")} icon={FilePlus2} title={c.w("newDraft")} lang={c.lang} busy={cmd.busy} saved={cmd.ok}><div className={styles.formGrid}>
     <Text id={"id-key-"+page} label={L(c,"Key","Clé")} value={f.key??""} set={v=>setF({...f,key:v})} hint="mal.cases"/>
     <Text id={"id-en-"+page} label={L(c,"Name (English)","Nom (anglais)")} value={f.en??""} set={v=>setF({...f,en:v})}/>
     <Text id={"id-fr-"+page} label={L(c,"Name (French)","Nom (français)")} value={f.fr??""} set={v=>setF({...f,fr:v})}/>
     <Pick id={"id-unit-"+page} label={L(c,"Unit","Unité")} value={f.unit??"COUNT"} set={v=>setF({...f,unit:v})} options={["COUNT","PERCENT","AMOUNT"]}/>
     <Pick id={"id-num-"+page} label={L(c,"Counted","Compté")} value={f.num??""} set={v=>setF({...f,num:v})} options={["",...bases]}/>
     <Text id={"id-numf-"+page} label={L(c,"Filter (optional)","Filtre (facultatif)")} value={f.numf??""} set={v=>setF({...f,numf:v})}/>
     {f.unit==="PERCENT"&&<><Pick id={"id-den-"+page} label={L(c,"Out of","Sur")} value={f.den??""} set={v=>setF({...f,den:v})} options={["",...bases]}/>
      <Text id={"id-denf-"+page} label={L(c,"Filter of the total (optional)","Filtre du total (facultatif)")} value={f.denf??""} set={v=>setF({...f,denf:v})}/></>}
     <Text id={"id-min-"+page} label={L(c,"Smallest count shown","Plus petit compte affiché")} value={f.min??""} set={v=>setF({...f,min:v})} type="number"/>
     <Text id={"id-ref-"+page} label={c.w("approvalRef")} value={f.ref??""} set={v=>setF({...f,ref:v})}/>
     <Text id={"id-reason-"+page} label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
     <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy}
      onClick={()=>void cmd.run("indicators",{pageId:page,indicatorKey:f.key,nameEn:f.en,nameFr:f.fr,unit:f.unit??"COUNT",numeratorBasis:f.num||null,numeratorFilter:f.numf||null,
       denominatorBasis:f.unit==="PERCENT"?f.den||null:null,denominatorFilter:f.unit==="PERCENT"?f.denf||null:null,minCell:f.min?Number(f.min):null,approvalRef:f.ref,reason:f.reason})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</InFrontDisclosure>
   </>;}}</Loaded>
 </section>;
}

export function IndicatorsPanel({c,page}:{c:Ctx;page:Page}){
 return <><Values c={c} page={page}/><Definitions c={c} page={page}/></>;
}

/** FIN-F-P13: copies of the M19 trial balance (EXPENSE accounts) mapped through the approved crosswalk. Spending in a period is the movement between two copies. */
export function ExpenditureFeeds({c}:{c:Ctx}){
 const {r,reload}=useData<{items:(Row&{lines:Row[]})[]}>("fin/expenditure-feeds");
 const [reason,setReason]=useState("");const cmd=useCommand(c,reload);
 return <section className={styles.panel}><h2>{L(c,"Expenditure read from billing","Dépenses lues dans la facturation")}</h2>
  <p className={styles.hint}>{L(c,"Each read copies the cumulative billing balances of the expense accounts at that moment. Read once at the start and once at the end of each period. An account without a crosswalk entry is named and makes a function total incomplete.",
   "Chaque lecture copie les soldes cumulés de facturation des comptes de charges à cet instant. Lisez une fois au début et une fois à la fin de chaque période. Un compte sans correspondance est nommé et rend incomplet le total d'une fonction.")}</p>
  <Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={[["asOf","Read at","Lu le"],["currency","Currency","Devise"],["mappedMinor","Mapped","Correspondant"],["unmappedMinor","Unmapped","Sans correspondance"],["unmappedAccounts","Accounts without crosswalk","Comptes sans correspondance"],["lineCount","Accounts","Comptes"]]}/>}</Loaded>
  <div className={styles.formGrid}><Text id="ef-reason" label={c.w("reason")} value={reason} set={setReason} area/></div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||reason.trim().length<5} onClick={()=>void cmd.run("fin/expenditure-feeds",{reason})}><RefreshCw aria-hidden="true"/>{L(c,"Read billing balances now","Lire les soldes de facturation")}</button></div>
  {cmd.view}
 </section>;
}
