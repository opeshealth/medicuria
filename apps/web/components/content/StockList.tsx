"use client";
// M30-S02 hospital stock list: pick the medicines this hospital holds from the national (Cameroon) reference, by
// browsing or by uploading the hospital's own list. Selections are institutional data and never clinical content:
// "Prepare formulary drafts" only creates DRAFT entries that still need independent approval and activation.
import {CheckSquare,FileUp,FilePlus2,RefreshCw,Square,X} from "lucide-react";
import {useRef,useState} from "react";
import {call} from "../../lib/content/client";
import type {Failure,Page} from "../../lib/content/client";
import {readStockFile} from "../../lib/content/stock-upload";
import type {StockLine} from "../../lib/content/stock-upload";
import {useLooksOnly} from "../../lib/app-shell/viewer-access";
import {ActionButton,ActionError,Badge,Empty,FailureView,Field,Loading,Notice,Pager,styles,useContent,useLoad} from "./ui";

type Ref={refCode:string;sourceKind:"LNME"|"AMM";innFr:string;innEn:string|null;brandPresentation:string|null;strength:string|null;form:string|null;
 ammNumber:string|null;holder:string|null;facilityTiers:string[];therapeuticClass:string|null;authorizationEnd:string|null;authorizationExpired:boolean;
 selected?:boolean;formularyEntryId?:string|null;score?:number;categoryKey?:string|null;categoryEn?:string|null;categoryFr?:string|null;categoryBasis?:"LNME"|"INGREDIENT_CANDIDATE"|null};
type Category={key:string;en:string;fr:string};
type RefPage=Page<Ref>&{selectedCount:number;draftedCount:number;categories?:Category[]};
type MatchLine={line:number;outcome:"CONFIDENT"|"AMBIGUOUS"|"NONE";candidates:Ref[]};
const TIERS=["HG_HC_HREF_CHR","HR","HD","CMA","CSI"];
const CHUNK=120;

function label(r:Ref,lang:string){
 const inn=lang==="en"&&r.innEn?r.innEn:r.innFr;
 return r.sourceKind==="AMM"?(r.brandPresentation??inn):[inn,r.strength,r.form].filter(Boolean).join(" · ");
}
function RefMeta({r}:{r:Ref}){
 const {t,lang}=useContent();
 return <span className={styles.hint}>
  <Badge tone={r.sourceKind==="LNME"?"ok":"info"}>{r.sourceKind==="LNME"?t("sl.kindLnme"):t("sl.kindAmm")}</Badge>{" "}
  {r.sourceKind==="AMM"&&<>{lang==="en"&&r.innEn?r.innEn:r.innFr}{r.ammNumber?` · AMM ${r.ammNumber}`:""}{r.holder?` · ${r.holder}`:""}</>}
  {r.sourceKind==="LNME"&&r.facilityTiers.length>0&&<>{t("sl.tiers")}: {r.facilityTiers.join(", ")}</>}
  {r.authorizationExpired&&<> <Badge tone="warn">{t("sl.expired")}</Badge></>}
  {r.categoryKey&&<> · {r.categoryBasis==="INGREDIENT_CANDIDATE"?t("sl.possibleCategory",{c:(lang==="fr"?r.categoryFr:r.categoryEn)??""}):(lang==="fr"?r.categoryFr:r.categoryEn)}</>}
 </span>;
}

export function StockList(){
 /** Who only reads the lists sees what is chosen; choosing is for the people who keep them. */
 const looks=useLooksOnly("formulary");
 const {t,lang}=useContent();
 const [q,setQ]=useState("");const [kind,setKind]=useState("");const [tier,setTier]=useState("");const [category,setCategory]=useState("");const [only,setOnly]=useState("");const [page,setPage]=useState(0);
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);
 const list=useLoad<RefPage>(s=>call("GET","stock-list/reference",{signal:s,query:{q:q.trim()||undefined,kind:kind||undefined,tier:tier||undefined,category:category||undefined,selected:only||undefined,page,size:25}}),[q,kind,tier,category,only,page]);
 // upload review state
 const [lines,setLines]=useState<StockLine[]|null>(null);const [results,setResults]=useState<MatchLine[]|null>(null);
 const [picks,setPicks]=useState<Record<number,string|null>>({});const [fileErr,setFileErr]=useState<string|null>(null);
 const [filter,setFilter]=useState<"ALL"|"CONFIDENT"|"AMBIGUOUS"|"NONE">("ALL");
 const fileRef=useRef<HTMLInputElement>(null);

 async function select(add:{refCode:string;source:string;uploadLine?:string}[],remove:string[]){
  for(let i=0;i<Math.max(add.length,remove.length);i+=CHUNK){
   const r=await call<{added:number;removed:number}>("POST","stock-list/selections",{body:{add:add.slice(i,i+CHUNK),remove:remove.slice(i,i+CHUNK)}});
   if(!r.ok)return r;
  }
  return null;
 }
 async function toggle(r:Ref){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const f=await select(r.selected?[]:[{refCode:r.refCode,source:"BROWSE"}],r.selected?[r.refCode]:[]);
  setBusy(false);if(f){setFailure(f);return;}list.reload();
 }
 async function onFile(file:File|undefined){
  if(!file)return;setFileErr(null);setResults(null);setLines(null);setPicks({});setDone(null);
  let parsed:StockLine[];
  try{parsed=await readStockFile(file);}catch(e){setFileErr(t(((e as Error).message==="too_large"?"sl.fileTooLarge":"sl.fileUnsupported")));return;}
  if(!parsed.length){setFileErr(t("sl.fileEmpty"));return;}
  if(parsed.length>3000){setFileErr(t("sl.fileTooLarge"));return;}
  setLines(parsed);setBusy(true);setFailure(null);
  const all:MatchLine[]=[];
  for(let i=0;i<parsed.length;i+=CHUNK){
   const r=await call<{lines:MatchLine[]}>("POST","stock-list/match",{body:{lines:parsed.slice(i,i+CHUNK).map(l=>({name:l.name,strength:l.strength,form:l.form,amm:l.amm}))}});
   if(!r.ok){setBusy(false);setFailure(r);return;}
   all.push(...r.data.lines.map(x=>({...x,line:x.line+i})));
  }
  setBusy(false);setResults(all);
  const p:Record<number,string|null>={};for(const x of all)p[x.line]=x.outcome==="CONFIDENT"?x.candidates[0].refCode:null;setPicks(p);
 }
 async function confirmUpload(){
  if(!results||!lines||busy)return;
  const add=Object.entries(picks).filter(([,c])=>c).map(([n,c])=>({refCode:c!,source:"UPLOAD",uploadLine:lines[Number(n)-1]?.raw}));
  if(!add.length)return;
  setBusy(true);setFailure(null);const f=await select(add,[]);setBusy(false);
  if(f){setFailure(f);return;}
  setDone(t("sl.uploadSaved",{n:add.length}));setResults(null);setLines(null);setPicks({});list.reload();
 }
 async function drafts(){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const r=await call<{drafted:number;linked:number}>("POST","stock-list/formulary-drafts",{body:{limit:200}});
  setBusy(false);if(!r.ok){setFailure(r);return;}
  setDone(t("sl.draftsDone",{n:r.data.drafted,l:r.data.linked}));list.reload();
 }
 const counts=results?{c:results.filter(x=>x.outcome==="CONFIDENT").length,a:results.filter(x=>x.outcome==="AMBIGUOUS").length,n:results.filter(x=>x.outcome==="NONE").length}:null;
 const chosen=Object.values(picks).filter(Boolean).length;
 const pending=list.data?list.data.selectedCount-list.data.draftedCount:0;

 return <div>
  <section className={styles.panel} aria-label={t("sl.summary")}>
   <h2>{t("sl.summary")}</h2>
   <p className={styles.hint}>{t("sl.intro")}</p>
   {list.data&&<p><strong>{t("sl.selectedCount",{n:list.data.selectedCount})}</strong> · {t("sl.draftedCount",{n:list.data.draftedCount})}</p>}
   <div className={styles.actions}>
    {!looks&&<ActionButton icon={FilePlus2} label={t("sl.prepareDrafts")} busy={busy} reason={pending>0?null:t("sl.nothingToDraft")} onClick={()=>void drafts()}/>}
   </div>
   <p className={styles.hint}>{t("sl.draftsNote")}</p>
   <ActionError failure={failure} onReload={()=>{setFailure(null);list.reload();}}/>
   {done&&<Notice>{done}</Notice>}
  </section>

  <div className={styles.cols}>
   <section className={styles.panel} aria-label={t("sl.browse")}>
    <h2>{t("sl.browse")}</h2>
    <div className={styles.filters}>
     <Field id="sl-q" label={t("sl.search")}><input id="sl-q" type="search" className={styles.input} value={q} maxLength={100} onChange={e=>{setQ(e.target.value);setPage(0);}}/></Field>
     <Field id="sl-k" label={t("sl.kind")}><select id="sl-k" className={styles.input} value={kind} onChange={e=>{setKind(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option><option value="LNME">{t("sl.kindLnme")}</option><option value="AMM">{t("sl.kindAmm")}</option></select></Field>
     <Field id="sl-c" label={t("sl.category")}><select id="sl-c" className={styles.input} value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{(list.data?.categories??[]).map(c=><option key={c.key} value={c.key}>{lang==="fr"?c.fr:c.en}</option>)}</select></Field>
     <Field id="sl-t" label={t("sl.tiers")}><select id="sl-t" className={styles.input} value={tier} onChange={e=>{setTier(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{TIERS.map(x=><option key={x} value={x}>{x}</option>)}</select></Field>
     <Field id="sl-o" label={t("sl.show")}><select id="sl-o" className={styles.input} value={only} onChange={e=>{setOnly(e.target.value);setPage(0);}}>
      <option value="">{t("sl.showAll")}</option><option value="true">{t("sl.showSelected")}</option><option value="false">{t("sl.showNotSelected")}</option></select></Field>
    </div>
    <div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={list.reload}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button></div>
    <div aria-busy={list.phase==="loading"} style={{marginTop:12}}>
     {list.phase==="loading"&&!list.data&&<Loading/>}
     {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
     {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
     {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
      <ul className={styles.list}>{list.data.items.map(r=><li key={r.refCode}>
       <button type="button" className={styles.row} role="checkbox" aria-checked={!!r.selected} disabled={busy||looks} onClick={()=>void toggle(r)}>
        <span>{r.selected?<CheckSquare aria-hidden="true"/>:<Square aria-hidden="true"/>} <strong>{label(r,lang)}</strong>
         {r.formularyEntryId&&<> <Badge tone="ok">{t("sl.inFormulary")}</Badge></>}</span>
        <RefMeta r={r}/>
       </button></li>)}</ul>
      <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
    </div>
   </section>

   {!looks&&<section className={styles.panel} aria-label={t("sl.upload")}>
    <h2>{t("sl.upload")}</h2>
    <p className={styles.hint}>{t("sl.uploadHint")}</p>
    <input ref={fileRef} id="sl-file" type="file" accept=".csv,.txt,.tsv,.xlsx" hidden onChange={e=>{void onFile(e.target.files?.[0]);e.target.value="";}}/>
    <div className={styles.actions}>
     <button type="button" className={styles.btn} disabled={busy} onClick={()=>fileRef.current?.click()}><FileUp aria-hidden="true"/>{t("sl.chooseFile")}</button>
     {results&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>{setResults(null);setLines(null);setPicks({});}}><X aria-hidden="true"/>{t("common.cancel")}</button>}
    </div>
    {fileErr&&<p role="alert" className={styles.hint}>{fileErr}</p>}
    {busy&&lines&&!results&&<Loading/>}
    {results&&counts&&<>
     <p role="status"><strong>{t("sl.matchSummary",{c:counts.c,a:counts.a,n:counts.n})}</strong></p>
     <Field id="sl-f" label={t("sl.show")}><select id="sl-f" className={styles.input} value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}>
      <option value="ALL">{t("sl.showAll")}</option><option value="CONFIDENT">{t("sl.outcome.CONFIDENT")}</option><option value="AMBIGUOUS">{t("sl.outcome.AMBIGUOUS")}</option><option value="NONE">{t("sl.outcome.NONE")}</option></select></Field>
     <ol className={styles.list} style={{marginTop:12}}>{results.filter(x=>filter==="ALL"||x.outcome===filter).slice(0,300).map(x=>{
      const l=lines![x.line-1];const id=`sl-pick-${x.line}`;
      return <li key={x.line} className={styles.panel} style={{margin:"0 0 8px"}}>
       <div><Badge tone={x.outcome==="CONFIDENT"?"ok":x.outcome==="AMBIGUOUS"?"warn":"danger"}>{t(`sl.outcome.${x.outcome}` as any)}</Badge>{" "}
        <strong>{t("sl.line",{n:x.line})}</strong>: {l?.raw}</div>
       {x.candidates.length>0?<Field id={id} label={t("sl.matchTo")} wide><select id={id} className={styles.input} value={picks[x.line]??""} onChange={e=>setPicks(p=>({...p,[x.line]:e.target.value||null}))}>
        <option value="">{t("sl.noMatch")}</option>
        {x.candidates.map(c=><option key={c.refCode} value={c.refCode}>{label(c,lang)}{c.sourceKind==="AMM"?" (AMM)":` (${t("sl.kindLnme")})`}{c.authorizationExpired?` — ${t("sl.expired")}`:""}</option>)}
       </select></Field>:<p className={styles.hint}>{t("sl.noCandidate")}</p>}
      </li>;})}</ol>
     <div className={styles.actions}>
      <ActionButton icon={CheckSquare} label={t("sl.confirmUpload",{n:chosen})} busy={busy} reason={chosen?null:t("sl.nothingChosen")} onClick={()=>void confirmUpload()}/>
     </div>
    </>}
   </section>}
  </div>
 </div>;
}
