"use client";
import {ArrowRight,FilePlus2,Link2,RefreshCw,Save,Send} from "lucide-react";
import {screenPath,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {facilityInputToIso,InFrontDisclosure,StateMessage} from "../dashboards/kit";
import {PatientPicker} from "../shared-pickers/pickers";
import type {MalSlug} from "../../lib/programmes/pages";
import {Badge,Decide,Loaded,Pick,Table,Text,lines,s,useCommand,useData,when,type Ctx,type Paged,type Row} from "./ExchangeWorkspace";
import {IndicatorsPanel} from "./IndicatorsPanel";
import {cellText} from "../../lib/programmes/codes";

/**
 * Malaria care pages (MAL-F-P01 to P04, P07 to P13) and the kit shared with the coverage and finance pages. Owner modules keep their records; these
 * pages show the canonical screen where the work is done and keep references, approved code lists, outcomes and deliveries only.
 */
export const L=(c:Ctx,en:string,fr:string)=>c.lang==="fr"?fr:en;
const SCREENS:Record<string,[string,string]>={
 "M03-S02":["Emergency intake","Admission en urgence"],"M03-S03":["Triage assessment","Évaluation de triage"],"M04-S03":["Admission assessment","Évaluation d'admission"],
 "M04-S07":["Discharge authorization","Autorisation de sortie"],"M05-S03":["Diagnosis and problem list","Diagnostics et liste de problèmes"],"M08-S01":["Medication worklist","Liste de travail des médicaments"],
 "M09-S01":["Medication administration record","Dossier d'administration des médicaments"],"M11-S01":["Laboratory orders","Demandes de laboratoire"],"M11-S02":["Laboratory request","Demande de laboratoire"],
 "M11-S07":["Result verification and release","Vérification et validation des résultats"],"M11-S09":["Laboratory report and amendment","Compte rendu de laboratoire et amendement"],
 "M13-S01":["Dispensing queue","File de dispensation"],"M13-S06":["Medication stock and expiry","Stock et péremption des médicaments"],"M16-S01":["Referral worklist","Liste des références"],
 "M17-P01-S03":["Obstetrics and gynecology follow-up","Suivi d'obstétrique et de gynécologie"],"M19-S01":["Billing account","Compte de facturation"],"M19-S02":["Charge capture","Saisie des frais"],
 "M19-S03":["Invoice review and issue","Revue et émission des factures"],"M19-S04":["Cashier payment","Encaissement"],"M19-S05":["Payment receipt","Reçu de paiement"],"M19-S06":["Refund and reversal","Remboursement et annulation"],
 "M19-S07":["Cashier shift reconciliation","Rapprochement de la session de caisse"],"M20-S01":["Payer eligibility review","Revue de l'éligibilité du payeur"],"M20-S02":["Payer authorization request","Demande d'accord du payeur"],
 "M20-S03":["Authorization tracking","Suivi des accords"],"M20-S04":["Claim preparation","Préparation des demandes de remboursement"],"M20-S05":["Claim submission and adjudication","Soumission et décision des demandes"],
 "M20-S06":["Claim appeal and settlement","Recours et règlement des demandes"],"M22-S01":["Stores inventory","Inventaire des magasins"],"M28-S03":["Financial analytics","Analyse financière"]};
/** The canonical screens of the owner modules. A programme page never repeats them. */
export function OwnerScreens({c,ids}:{c:Ctx;ids:string[]}){
 return <section className={styles.panel}><h2>{c.w("ownerScreens")}</h2><ul>{ids.map(id=><li key={id}>
  <a className={styles.link} href={screenPath(id)}><ArrowRight size={20} aria-hidden="true"/>{L(c,...(SCREENS[id]??[screenLabel(id,"en"),screenLabel(id,"fr")]))}</a></li>)}</ul></section>;
}
/** A page whose owner, adapter or approved definition does not exist yet: it says why and changes nothing. */
export function Unavailable({c,en,fr}:{c:Ctx;en:string;fr:string}){
 return <div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true"><strong>{c.w("notAvailable")}</strong><p>{L(c,en,fr)}</p></div>;
}

/** Approved code lists. A list is a draft until a second person activates it; nothing is shipped. */
export function CodeLists({c,programme,purpose,pairs}:{c:Ctx;programme:"MAL"|"UHC"|"FIN";purpose:string;pairs?:boolean}){
 const {r,reload}=useData<{items:Row[]}>("code-lists?programme="+programme);
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 return <section className={styles.panel}><h2>{c.w("codeLists")} · {purpose}</h2>
  <Loaded c={c} r={r} reload={reload}>{d=>{const mine=d.items.filter(x=>x.purpose===purpose);return mine.length?<Table c={c} rows={mine}
   cols={[["revision","Revision","Révision"],["status","Status","Statut"],["codes","Codes","Codes"],["approvalRef","Approval","Approbation"],["createdAt","Created","Créé"]]}
   action={x=>x.status==="DRAFT"?<Decide c={c} path={`code-lists/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>:null}/>
   :<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{L(c,"No approved list. Nothing is accepted for this use.","Aucune liste approuvée. Rien n'est accepté pour cet usage.")}</div>;}}</Loaded>
  <InFrontDisclosure label={c.w("newDraft")} icon={FilePlus2} title={c.w("newDraft")} lang={c.lang} busy={cmd.busy} saved={cmd.ok}><div className={styles.formGrid}>
   <Text id={"cl-codes-"+purpose} label={c.w(pairs?"crosswalk":"codes")} value={f.codes??""} set={v=>setF({...f,codes:v})} area/>
   <Text id={"cl-ref-"+purpose} label={c.w("approvalRef")} value={f.ref??""} set={v=>setF({...f,ref:v})}/>
   <Text id={"cl-reason-"+purpose} label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("code-lists",{programme,purpose,codes:lines(f.codes??""),approvalRef:f.ref,reason:f.reason})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</InFrontDisclosure>
 </section>;
}

/** Malaria cases to pick from: the shared case record filtered by the MAL programme of approved conditions. */
function useCases(){return useData<Paged>("sur/cases?programme=MAL&size=100&page=0");}
function CasePick({c,value,set,optional}:{c:Ctx;value:string;set:(id:string,patient:string)=>void;optional?:boolean}){
 const {r,reload}=useCases();
 return <Loaded c={c} r={r} reload={reload}>{d=><div className={styles.field}><label htmlFor="m-case">{c.w(optional?"caseOptional":"caseRequired")}</label>
  <select id="m-case" className={styles.input} value={value} onChange={e=>{const k=d.items.find(x=>x.id===e.target.value);set(e.target.value,String(k?.patientRef??""));}}>
   <option value="">{optional?c.w("none"):"—"}</option>{d.items.map(k=><option key={String(k.id)} value={String(k.id)}>{s(k.episodeRef)} · {s(k.conditionCode)} · {cellText(c.lang,k.state)}</option>)}</select></div>}</Loaded>;
}

const LINK_COLS:[string,string,string][]=[["kind","Kind","Type"],["targetModule","Module","Module"],["targetRef","Record","Enregistrement"],["targetVersion","Version","Version"],["testCode","Test","Test"],["caseId","Case","Cas"],["status","Status","Statut"],["createdAt","Linked","Lié"]];
/** References from a malaria case or patient to owner records, for one page. */
function CareLinks({c,page,kinds,test}:{c:Ctx;page:string;kinds:string[];test?:boolean}){
 const {r,reload}=useData<{items:Row[]}>("mal/links?page="+page);
 const [kase,setKase]=useState(""),[patient,setPatient]=useState("");const [f,setF]=useState<Record<string,string>>({kind:kinds[0]});const cmd=useCommand(c,reload);
 return <>
  <section className={styles.panel}><h2>{c.w("links")}</h2><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={LINK_COLS}
   action={x=>x.status==="ACTIVE"&&x.kind!=="LAB_RESULT"?<Decide c={c} path={`mal/links/${x.id}/withdraw`} version={x.version} after={reload} buttons={[{label:c.w("withdraw"),body:{},danger:true}]}/>:null}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("link")}</h2>
   <CasePick c={c} value={kase} set={(id,p)=>{setKase(id);if(p)setPatient(p);}} optional={page==="MAL-F-P02"}/>
   {!kase&&<PatientPicker id={"m-patient-"+page} value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>}
   <div className={styles.formGrid}>
    <Pick id={"m-kind-"+page} label={c.w("kind")} value={f.kind??kinds[0]} set={v=>setF({...f,kind:v})} options={kinds}/>
    <Text id={"m-target-"+page} label={c.w("target")} value={f.target??""} set={v=>setF({...f,target:v})}/>
    <Text id={"m-version-"+page} label={c.w("targetVersion")} value={f.version??""} set={v=>setF({...f,version:v})} type="number"/>
    {test&&<Text id={"m-test-"+page} label={c.w("testCode")} value={f.test??""} set={v=>setF({...f,test:v})}/>}
    <Text id={"m-reason-"+page} label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!patient||(!kase&&page!=="MAL-F-P02")}
    onClick={()=>void cmd.run("mal/links",{pageId:page,caseId:kase||null,patientRef:patient,kind:f.kind??kinds[0],targetRef:f.target,targetVersion:f.version?Number(f.version):null,testCode:test?f.test:null,reason:f.reason})}><Link2 aria-hidden="true"/>{c.w("link")}</button></div>
   {cmd.view}</section></>;
}

// ---- MAL-F-P01
function Overview({c}:{c:Ctx}){
 const {r,reload}=useData<Row>("mal/overview");
 return <Loaded c={c} r={r} reload={reload}>{d=><>
  {d.indicatorsBlockedBy?<div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true">{c.w("indicatorsBlocked")}</div>:null}
  {d.configured===false?<StateMessage kind="empty" message={c.w("noCondition")}/>:<section className={styles.panel}>
   <p>{L(c,"Open signals","Signaux ouverts")}: <strong>{s(d.openSignals)}</strong> · {c.w("overdue")}: <strong>{s(d.notificationOverdue)}</strong> · {L(c,"Outcomes waiting for review","Issues en attente de revue")}: <strong>{s(d.outcomesWaitingReview)}</strong> · {c.w("links")}: <strong>{s(d.activeCareLinks)}</strong></p>
   <Table c={c} rows={(d.casesByState as Row[])??[]} cols={[["state","State","État"],["n","Cases","Cas"]]}/>
   <Table c={c} rows={(d.approvedCodeLists as Row[])??[]} cols={[["purpose","List","Liste"],["revision","Revision","Révision"],["status","Status","Statut"]]}/></section>}
  <IndicatorsPanel c={c} page="MAL-F-P01"/></>}</Loaded>;
}
// ---- MAL-F-P04: evidence arrives from the M11 relay only
function Results({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[]}>("mal/links?page=MAL-F-P04");
 return <section className={styles.panel}><h2>{L(c,"Verified evidence sent","Preuves vérifiées envoyées")}</h2>
  <p className={styles.hint}>{L(c,"Verification is done in the laboratory. Each verified or corrected result of an approved test is listed here with its outgoing message.","La vérification se fait au laboratoire. Chaque résultat vérifié ou corrigé d'un test approuvé apparaît ici avec son message sortant.")}</p>
  <Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={[["targetRef","Result","Résultat"],["targetVersion","Version","Version"],["testCode","Test","Test"],["caseId","Case","Cas"],["eventId","Message","Message"],["status","Status","Statut"],["createdAt","Received","Reçu"]]}/>}</Loaded></section>;
}
// ---- MAL-F-P09
function Outcomes({c}:{c:Ctx}){
 const [kase,setKase]=useState("");
 return <><section className={styles.panel}><CasePick c={c} value={kase} set={id=>setKase(id)}/></section>{kase&&<CaseOutcome key={kase} c={c} id={kase}/>}</>;
}
/** Outcomes of a malaria case, and the form to add one. */
function CaseOutcome({c,id}:{c:Ctx;id:string}){
 const {r,reload}=useData<{items:Row[];current:Row}>(`mal/cases/${id}/outcomes`);
 const [f,setF]=useState<Record<string,string>>({outcome:"UNKNOWN",attribution:"UNKNOWN"});const cmd=useCommand(c,reload);
 return <>
  <section className={styles.panel}><h2>{c.w("currentOutcome")}</h2><Loaded c={c} r={r} reload={reload}>{d=><>
   <p><Badge v={d.current.outcome}/> · {c.w("attribution")}: <Badge v={d.current.attribution}/></p>
   <Table c={c} rows={d.items} cols={[["revision","Revision","Révision"],["outcome","Outcome","Issue"],["attribution","Attribution","Imputation"],["outcomeDate","Date","Date"],["sourceRef","Source","Source"],["status","Status","Statut"],["eventId","Message","Message"]]}
    action={x=>x.status==="PROPOSED"?<Decide c={c} path={`mal/outcomes/${x.id}/review`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>:null}/></>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2><div className={styles.formGrid}>
   <Pick id="o-outcome" label={c.w("outcome")} value={f.outcome??""} set={v=>setF({...f,outcome:v})} options={["UNKNOWN","RECOVERED","ON_TREATMENT","TRANSFERRED_OUT","LOST_TO_FOLLOW_UP","DIED"]}/>
   <Pick id="o-attr" label={c.w("attribution")} value={f.attribution??""} set={v=>setF({...f,attribution:v})} options={["UNKNOWN","ATTRIBUTED","NOT_ATTRIBUTED"]}/>
   <Text id="o-date" label={c.w("outcomeDate")} value={f.date??""} set={v=>setF({...f,date:v})} type="date"/>
   <Text id="o-source" label={c.w("sourceRef")} value={f.source??""} set={v=>setF({...f,source:v})}/>
   <Text id="o-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run(`mal/cases/${id}/outcomes`,{outcome:f.outcome,attribution:f.attribution,outcomeDate:f.date||null,sourceRef:f.source||null,reason:f.reason})}><Send aria-hidden="true"/>{c.w("propose")}</button></div>{cmd.view}</section></>;
}
// ---- MAL-F-P10 and P12
function Deliveries({c,kind}:{c:Ctx;kind:"ANTENATAL"|"CAMPAIGN"}){
 const {r,reload}=useData<{items:Row[]}>("mal/interventions?kind="+kind);
 const [patient,setPatient]=useState("");const [f,setF]=useState<Record<string,string>>({status:"DELIVERED"});const [synthetic,setSynthetic]=useState(false);const cmd=useCommand(c,reload);
 const anc=kind==="ANTENATAL";
 return <>
  <CodeLists c={c} programme="MAL" purpose="PRODUCT"/>
  <section className={styles.panel}><h2>{L(c,"Recorded deliveries","Distributions enregistrées")}</h2><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items}
   cols={[["deliveredAt","Given at","Donné le"],[anc?"obstetricEpisodeRef":"campaignRound",anc?"Episode":"Round",anc?"Épisode":"Tournée"],["productCode","Product","Produit"],["quantity","Quantity","Quantité"],["unit","Unit","Unité"],["deliveryStatus","Delivery","Distribution"],["status","Status","Statut"]]}
   action={x=>x.status==="RECORDED"?<Decide c={c} path={`mal/interventions/${x.id}/void`} version={x.version} after={reload} buttons={[{label:c.w("voidIt"),body:{},danger:true}]}/>:null}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("record")}</h2>
   {anc&&<PatientPicker id="i-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>}
   <div className={styles.formGrid}>
    {anc?<Text id="i-episode" label={c.w("episode")} value={f.episode??""} set={v=>setF({...f,episode:v})}/>:<Text id="i-round" label={c.w("round")} value={f.round??""} set={v=>setF({...f,round:v})}/>}
    <Text id="i-product" label={c.w("product")} value={f.product??""} set={v=>setF({...f,product:v})}/>
    <Text id="i-qty" label={c.w("quantity")} value={f.qty??""} set={v=>setF({...f,qty:v})}/>
    <Text id="i-unit" label={c.w("unit")} value={f.unit??""} set={v=>setF({...f,unit:v})}/>
    <Pick id="i-status" label={c.w("status")} value={f.status??"DELIVERED"} set={v=>setF({...f,status:v})} options={["DELIVERED","NOT_DELIVERED"]}/>
    {f.status==="NOT_DELIVERED"&&<Text id="i-why" label={c.w("notDeliveredReason")} value={f.why??""} set={v=>setF({...f,why:v})}/>}
    <Text id="i-at" label={c.w("deliveredAt")} value={f.at??""} set={v=>setF({...f,at:v})} type="datetime-local"/>
    <Text id="i-policy" label={c.w("policyVersion")} value={f.policy??""} set={v=>setF({...f,policy:v})}/>
    <Text id="i-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <label className={styles.check}><input type="checkbox" checked={synthetic} onChange={e=>setSynthetic(e.target.checked)}/>{c.w("synthetic")}</label>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!f.at||(anc&&!patient)} onClick={()=>void cmd.run("mal/interventions",{kind,patientRef:anc?patient:null,
    obstetricEpisodeRef:anc?f.episode:null,campaignRound:anc?null:f.round,productCode:f.product,quantity:f.qty,unit:f.unit,deliveryStatus:f.status,notDeliveredReason:f.status==="NOT_DELIVERED"?f.why:null,
    deliveredAt:f.at?new Date(facilityInputToIso(f.at)).toISOString():null,policyVersion:f.policy,synthetic,reason:f.reason})}><Save aria-hidden="true"/>{c.w("record")}</button></div>{cmd.view}</section></>;
}


/** Owner modules a live read came from, with the time of each read. A reading older than the facility limit is labelled stale. */
export function OwnerReadings({c,owners,staleAfterMinutes}:{c:Ctx;owners:Row[];staleAfterMinutes?:unknown}){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(t);},[]);
 const limit=typeof staleAfterMinutes==="number"?staleAfterMinutes*60000:null;
 const stale=limit!==null&&owners.some(o=>typeof o.readAt==="string"&&now-new Date(o.readAt).getTime()>limit);
 return <>{stale&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-stale="true">{c.w("staleReading")}</div>}
  <p className={styles.hint}>{owners.map(o=><span key={String(o.module)}>{c.w("ownerRead")} {String(o.module)}: <Badge v={o.state}/> {c.w("readAt")} {when(c.lang,o.readAt)} · </span>)}</p></>;
}
/** MAL-F-P13: balances of the approved commodities, read live from M13 and M22. No figure is shown when an owner is down or its answer is incomplete. */
function Commodities({c}:{c:Ctx}){
 const {r,reload}=useData<{state:string;items:Row[];owners:Row[];staleAfterMinutes?:number}>("mal/commodities");
 return <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=>d.state==="LIST_NOT_APPROVED"?<div className={`${styles.banner} ${styles.bannerWarn}`} role="status" data-fail-closed="true">{c.w("listMissing")}</div>
  :<><OwnerReadings c={c} owners={d.owners} staleAfterMinutes={d.staleAfterMinutes}/>
   {d.state!=="READ"?<div className={`${styles.banner} ${styles.bannerDanger}`} role="alert" data-fail-closed="true">{c.w("ownerDown")}</div>
   :<Table c={c} rows={d.items} cols={[["code","Code","Code"],["status","Status","Statut"],["pharmacyAvailable","Pharmacy available","Disponible pharmacie"],["pharmacyUnit","Unit","Unité"],
     ["nearestExpiry","Nearest expiry","Péremption la plus proche"],["daysToNearestExpiry","Days to expiry","Jours avant péremption"],["heldOnHand","Quarantined or recalled","En quarantaine ou rappelé"],
     ["expiredOnHand","Expired on hand","Périmé en stock"],["storesUsable","Stores usable","Utilisable magasins"],["storesReorderPoint","Reorder point","Seuil de réapprovisionnement"]]}/>}
   <p><button type="button" className="button-primary" onClick={reload}><RefreshCw aria-hidden="true"/>{L(c,"Read again","Relire")}</button></p></>}</Loaded></section>;
}
/** The malaria pages. Where triage, laboratory or pharmacy already own the work, the page links to their screen. */
export const MAL_CARE:Record<Exclude<MalSlug,"cases"|"case-review"|"report">,(p:{c:Ctx})=>ReactNode>={
 dashboard:Overview,
 screening:({c})=><><OwnerScreens c={c} ids={["M03-S03","M05-S03"]}/><CareLinks c={c} page="MAL-F-P02" kinds={["TRIAGE","DIAGNOSIS"]}/></>,
 orders:({c})=><><OwnerScreens c={c} ids={["M11-S01","M11-S02"]}/><CodeLists c={c} programme="MAL" purpose="TEST"/><CareLinks c={c} page="MAL-F-P03" kinds={["LAB_ORDER"]} test/></>,
 results:({c})=><><OwnerScreens c={c} ids={["M11-S07","M11-S09"]}/><Results c={c}/><CodeLists c={c} programme="MAL" purpose="TEST_SYSTEM" pairs/><CodeLists c={c} programme="MAL" purpose="ORGANISM_MAP" pairs/></>,
 care:({c})=><><OwnerScreens c={c} ids={["M08-S01","M09-S01","M13-S01"]}/><CareLinks c={c} page="MAL-F-P07" kinds={["PRESCRIPTION","ADMINISTRATION","DISPENSE"]}/></>,
 admission:({c})=><><OwnerScreens c={c} ids={["M04-S03","M04-S07","M16-S01"]}/><CareLinks c={c} page="MAL-F-P08" kinds={["ADMISSION","DISCHARGE","REFERRAL"]}/></>,
 outcomes:({c})=><><OwnerScreens c={c} ids={["M04-S07","M05-S03"]}/><Outcomes c={c}/></>,
 maternal:({c})=><><OwnerScreens c={c} ids={["M17-P01-S03","M09-S01"]}/><Deliveries c={c} kind="ANTENATAL"/><CareLinks c={c} page="MAL-F-P10" kinds={["ANC_EPISODE"]}/></>,
 vaccination:({c})=><Unavailable c={c} en="One general immunisation owner must be decided first; a malaria-only vaccine register would duplicate it. Nothing is recorded here." fr="Un responsable général de la vaccination doit d'abord être choisi ; un registre de vaccins propre au paludisme en ferait un doublon. Rien n'est enregistré ici."/>,
 campaigns:({c})=><><OwnerScreens c={c} ids={["M22-S01"]}/><Deliveries c={c} kind="CAMPAIGN"/></>,
 stock:({c})=><><OwnerScreens c={c} ids={["M13-S06","M22-S01"]}/><Commodities c={c}/><CodeLists c={c} programme="MAL" purpose="COMMODITY"/></>
};
