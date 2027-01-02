"use client";
/** Statutory deductions (11-payroll.html): the rules the payroll service calculates with. Rates are never typed in the screen: they are the stored, approved rule set. */
import {Check,Clock,FilePlus,Landmark,Pencil,X} from "lucide-react";
import {useState} from "react";
import {call,parseJsonObject} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {DwCard,DwEmpty,DwKv,DwPill} from "../dw/Dw";
import {facilityCurrencyCode,facilityToday} from "../../../lib/facility-profile";
import {fmtDay} from "../ui";
import {NcForm} from "./forms";
import {Acts,ActionFail,Alert,Failed,Loading,M24,PayBtn,PayForm,PayHead,useApi,useCommand,usePay,refusal} from "./kit";
import {exampleRules,payHome,proposedCnps,ratesInUse,ratesStart,type RuleSet} from "./data";
import {usePaySettings} from "./hooks";
import {ratesDocument} from "./ratesDoc";

type Comp={code?:string;kind?:string;type?:string;[k:string]:unknown};
const shown=(c:Comp)=>Object.entries(c).filter(([k])=>!["code","kind","type"].includes(k)).map(([k,v])=>`${k}: ${typeof v==="object"?JSON.stringify(v):String(v)}`).join(" · ");

function Components({r}:{r:RuleSet}){
 const {t}=usePay();
 const comps=Array.isArray((r.rules as {components?:unknown}|null)?.components)?((r.rules as {components:Comp[]}).components):[];
 if(!comps.length)return <DwEmpty>{t("ded.noComponents")}</DwEmpty>;
 return <div className="cx-tb"><table className="list-rows" aria-label={t("ded.components")}>
  <thead><tr><th scope="col">{t("doc.code")}</th><th scope="col">{t("c.kind")}</th><th scope="col">{t("ded.type")}</th><th scope="col">{t("ded.values")}</th></tr></thead>
  <tbody>{comps.map((c,i)=><tr key={i}><td data-l={t("doc.code")}><div><b>{String(c.code??"—")}</b></div></td><td data-l={t("c.kind")}><div>{String(c.kind??"—")}</div></td>
   <td data-l={t("ded.type")}><div>{String(c.type??"—")}</div></td><td data-l={t("ded.values")}><div>{shown(c)||"—"}</div></td></tr>)}</tbody></table></div>;
}


/* 11-payroll drawn sections (18 Dec 2026 guide audit): Rates (Deduction · Employee · Employer · Up to (monthly)) and one band table each for IRPP, RAV and TDL
   (Up to (monthly) · % · XAF), read from the stored, approved rule set. A value the rule set does not carry shows "—"; nothing is typed or invented here. */
const val=(c:Comp,...keys:string[])=>{for(const k of keys){const v=c[k];if(v!==undefined&&v!==null&&v!=="")return String(v);}return "—";};
function DrawnRates({r,cur}:{r:RuleSet;cur:string}){
 const {lang}=usePay();const l=(en:string,fr:string)=>lang==="fr"?fr:en;
 const comps=Array.isArray((r.rules as {components?:unknown}|null)?.components)?((r.rules as {components:Comp[]}).components):[];
 const upTo=l("Up to (monthly)","Jusqu’à (mensuel)");
 const rates=comps.filter(c=>!Array.isArray(c.brackets)&&!Array.isArray(c.bands)&&String(c.kind??"").toUpperCase()!=="EARNING");
 // The service stores bands as "brackets" with a decimal rate (0.1 = 10 %), and a contribution's rate under "rate" with its kind saying who pays.
 const listOf=(c:Comp|undefined)=>(Array.isArray(c?.brackets)?c.brackets:Array.isArray(c?.bands)?c.bands:null) as Comp[]|null;
 const pct=(v:unknown)=>/^\d+(\.\d+)?$/.test(String(v??""))?String(Number((Number(v)*100).toFixed(6)))+" %":"—";
 const side=(c:Comp,employer:boolean)=>(String(c.kind??"").toUpperCase()==="EMPLOYER_CONTRIBUTION")===employer?pct(c.rate):"—";
 const band=(code:string)=>comps.find(c=>String(c.code??"").toUpperCase()===code&&listOf(c));
 const tb=(label:string,cols:string[],rows:string[][])=>rows.length?<div className="cx-tb"><table className="list-rows" aria-label={label}><thead><tr>{cols.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{rows.map((row,i)=><tr key={i}>{row.map((c,j)=><td key={j} data-l={cols[j]}><div>{j===0?<b>{c}</b>:c}</div></td>)}</tr>)}</tbody></table></div>
  :<DwEmpty>{l("The approved rule set has no such entry.","Le jeu de règles approuvé n’a pas cette entrée.")}</DwEmpty>;
 return <>
  <DwCard title={l("Rates","Taux")}>{tb(l("Rates","Taux"),[l("Deduction","Retenue"),l("Employee","Salarié"),l("Employer","Employeur"),upTo],
   rates.map(c=>[String(c.code??"—"),side(c,false),side(c,true),val(c,"ceiling","cap","upTo","limit")]))}</DwCard>
  {["IRPP","RAV","TDL"].map(code=>{const c=band(code);const bands=listOf(c)??[];
   return <DwCard key={code} title={code}>{tb(code,[upTo,"%",cur||l("Amount","Montant")],bands.map(b=>[val(b,"upTo","limit","to"),pct(b.rate),val(b,"amount","value")]))}</DwCard>;})}
 </>;
}

/** formOnly: without the button that takes a whole rules document as text (the hospital settings offer fields only). */
export function Deductions({embedded,formOnly,onSaved}:{embedded?:boolean;formOnly?:boolean;onSaved?:()=>void}){
 const {t,lang,who}=usePay();
 const rules=useApi<RuleSet[]>("rule-sets",undefined,[]);
 const settings=usePaySettings();
 const cmd=useCommand();
 const saved=()=>{rules.reload();onSaved?.();};
 const [dlg,setDlg]=useState<null|"rates"|"doc"|{id:string;version:number}>(null);
 if(rules.phase==="loading"&&!rules.data)return <Loading/>;
 if(rules.phase==="failed"&&rules.failure&&!rules.data)return <Failed failure={rules.failure} onRetry={rules.reload}/>;
 const all=rules.data??[];
 const drafts=all.filter(x=>x.status==="DRAFT");
 const current=ratesInUse(all);
 const home=payHome(all);
 const decide=(r:RuleSet,approve:boolean,note?:string)=>call("POST",`rule-sets/${r.id}/decision`,{body:{expectedVersion:r.version,approve,...(note?{note}:{})}});
 const name=(r:RuleSet)=>`${r.countryCode} · ${r.employerCode} · ${t("ded.version",{v:r.ruleVersion})}`;
 return <>
  {!embedded&&<PayHead title={t("ded.title")} sub={t("ded.sub")} icon={Landmark} acts={<>
   <PayBtn kind="p" label={t("ded.propose")} icon={Pencil} need={M24.rulesManage} onClick={()=>setDlg("rates")}/>
   <PayBtn label={t("ded.proposeDoc")} icon={FilePlus} need={M24.rulesManage} onClick={()=>setDlg("doc")}/></>}/>}
  {embedded&&<Acts><PayBtn kind="p" label={t("ded.propose")} icon={Pencil} need={M24.rulesManage} onClick={()=>setDlg("rates")}/>
   {!formOnly&&<PayBtn label={t("ded.proposeDoc")} icon={FilePlus} need={M24.rulesManage} onClick={()=>setDlg("doc")}/>}</Acts>}
  <ActionFail failure={cmd.failure} onReload={()=>{rules.reload();cmd.clear();}}/>
  {current?.oldMeaning&&<Alert title={lang==="fr"?"Ces taux approuvés ne paient plus personne":"These approved rates pay nobody any more"}
   text={lang==="fr"?"Ils ont été approuvés quand la CAC, l’IRPP, la RAV et la TDL avaient un autre sens. Proposez de nouveau les taux, puis faites-les approuver par une autre personne. Le jeu approuvé reste conservé tel quel.":"They were approved when CAC, IRPP, RAV and TDL meant something else. Propose the rates again and have another person approve them. The approved set is kept as it is."}/>}
  {drafts.length>0&&<p className="fnote">{lang==="fr"?"Avant d’approuver : les chiffres repris des réglages sont des valeurs standard, à confirmer par le comptable.":"Before approving: the figures taken from the settings are standard values, to be confirmed by the accountant."}</p>}
  {drafts.map(r=><div key={r.id} className="tbb"><Clock aria-hidden="true"/><b>{t("ded.waiting")}</b><span>{name(r)} · {fmtDay(r.effectiveFrom)} · {r.sourceReference} · {who(r.createdBy)??"—"}</span>
   <PayBtn kind="p" label={t("c.approve")} icon={Check} need={M24.rulesApprove} busy={cmd.busy} confirmFor={name(r)} onClick={()=>void cmd.run(()=>decide(r,true),saved,t("c.approved"))}/>
   <PayBtn label={t("c.refuse")} icon={X} need={M24.rulesApprove} onClick={()=>setDlg({id:r.id,version:r.version})}/></div>)}
  <DwCard title={t("ded.current")}>
   {!current?<DwEmpty>{t("ded.none")}</DwEmpty>:<>
    <DwKv rows={[[t("ded.country"),current.countryCode],[t("ded.employer"),current.employerCode],[t("ded.versionLabel"),String(current.ruleVersion)],[t("run.currency"),String(current.currency).trim()],
     [t("ded.effective"),fmtDay(current.effectiveFrom)],[t("ded.source"),current.sourceReference],[t("c.approved"),who(current.approvedBy)??"—"]]}/>
    <Components r={current}/></>}
  </DwCard>
  {current&&<DrawnRates r={current} cur={String(current.currency??"").trim()}/>}
  {all.filter(x=>x!==current&&x.status!=="DRAFT").length>0&&<DwCard title={t("ded.earlier")}>
   <ul className="tl">{all.filter(x=>x!==current&&x.status!=="DRAFT").map(r=><li key={r.id}><b>{name(r)}</b><small>{fmtDay(r.effectiveFrom)} · {r.sourceReference}</small>
    <span><DwPill tone={r.status==="REJECTED"?"urg":"rou"}>{enumLabel(lang,"rules",r.status)}</DwPill></span></li>)}</ul></DwCard>}
  {/* The first rates of a hospital have nothing to start from: the same form then also asks the country, the employer code and the currency. */}
  {dlg==="rates"&&<NcForm kind="rates" onClose={()=>setDlg(null)} initial={{...home,...proposedCnps(settings),currency:home.currency||facilityCurrencyCode()||"",from:ratesStart(facilityToday(),current)}}
   first={[...(current?[]:[{name:"country",label:t("ded.country"),required:true,maxLength:2,hint:t("run.codeHint")},{name:"employer",label:t("ded.employer"),required:true,maxLength:32,hint:t("ded.employerHint")},
    {name:"currency",label:t("run.currency"),required:true,maxLength:3}]),{name:"from",label:t("ded.effective"),type:"date" as const,required:true,hint:t("ded.fromHint")}]} onSend={async v=>{
   const country=(current?.countryCode??v.country).trim().toUpperCase(),employer=(current?.employerCode??v.employer).trim().toUpperCase(),currency=String(current?.currency??v.currency).trim().toUpperCase();
   if(!/^[A-Z]{2}$/.test(country)||!/^[A-Z0-9_-]{1,32}$/.test(employer)||!/^[A-Z]{3}$/.test(currency))return t("run.codeHint");
   let doc:Record<string,unknown>;
   try{doc=ratesDocument(current??{rules:null,currency},v);}catch{return t("ded.badRates");}
   const r=await call("POST","rule-sets",{body:{countryCode:country,employerCode:employer,currency,
    effectiveFrom:v.from,rules:doc,sourceReference:"Rates form (11-payroll)"}});
   if(r.ok)saved();
   return refusal(lang,r);}}/>}
  {dlg==="doc"&&<PayForm title={t("ded.proposeDoc")} intro={t("ded.docIntro")} submit={t("c.sendApproval")} onClose={()=>setDlg(null)}
   initial={{...home,from:ratesStart(facilityToday(),current),json:exampleRules(String(current?.currency??"").trim())}}
   fields={[{name:"country",label:t("ded.country"),required:true,maxLength:2,hint:t("run.codeHint")},{name:"employer",label:t("ded.employer"),required:true,maxLength:32},
    {name:"currency",label:t("run.currency"),required:true,maxLength:3,hint:t("run.codeHint")},{name:"from",label:t("ded.effective"),type:"date",required:true},
    {name:"source",label:t("ded.source"),required:true,maxLength:300},{name:"json",label:t("ded.json"),type:"area",required:true,rows:10}]}
   onSubmit={async v=>{
    const country=v.country.trim().toUpperCase(),employer=v.employer.trim().toUpperCase(),currency=v.currency.trim().toUpperCase();
    if(!/^[A-Z]{2}$/.test(country)||!/^[A-Z0-9_-]{1,32}$/.test(employer)||!/^[A-Z]{3}$/.test(currency))return t("run.codeHint");
    const parsed=parseJsonObject(v.json);
    if(!parsed.value)return t("ded.badJson");
    const r=await call("POST","rule-sets",{body:{countryCode:country,employerCode:employer,currency,effectiveFrom:v.from,rules:parsed.value,sourceReference:v.source.trim()}});
    if(r.ok){saved();return null;}return refusal(lang,r);}}/>}
  {dlg&&typeof dlg==="object"&&<PayForm title={t("c.refuse")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{const r=all.find(x=>x.id===dlg.id);if(!r)return t("c.notFound");const x=await decide(r,false,v.why.trim());if(x.ok){saved();return null;}return refusal(lang,x);}}/>}
 </>;
}
