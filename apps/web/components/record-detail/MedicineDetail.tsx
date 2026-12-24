"use client";
/**
 * One medicine of the hospital formulary, read through /api/content/proxy/formulary/{id}: its names, form and strength, route,
 * permitted use and restrictions, approval and history as the content service recorded them; its other names from the terminology
 * list when the reader may see it; and the pharmacy's batches of it when the reader may see stock. Each extra part fails on its own
 * and never hides the rest. Institutional drug reference and stock data is never deleted, so this page offers no delete action:
 * changes to the entry stay in the formulary editor under its two-person approval.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {Dw5} from "../drawn/Dw5";
import {sellingUnitLabel} from "../../lib/pharmacy/selling-unit.mjs";
import {useCallback,useMemo} from "react";
import {BookOpen,Layers,Package,ShieldAlert,Tags,UserCheck} from "lucide-react";
import {type Tone} from "../dashboards/kit";
import {Badge,Panel,StateMessage} from "./drawn-kit";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile} from "../../lib/facility-profile";
import {enumLabel} from "../../lib/content/i18n";
import {recordPath} from "./detail-routes.mjs";
import {showDay,stockForProduct,usableBatch} from "./medicine-links.mjs";
import {Facts,RecordLink,RecordPage,RecordRows,Related,Timeline,detailCss as css,readJson,rows,s,useDetailText,usePart,useRecord,useWhen,useWho,type Failure,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Medicine",medicine:"Medicine",name:"Name",nameEn:"Name in English",nameFr:"Name in French",code:"Product code",form:"Form and strength",route:"Route",
  entry:"Formulary entry",version:"Version",status:"Status",use:"Use and safety",permittedUse:"Permitted use",restrictions:"Restrictions",noRestrictions:"No restriction is recorded for this medicine.",
  names:"Other names and class",synonyms:"Other names",noSynonyms:"No other name is recorded.",family:"Class",namesDenied:"Your role cannot read the terminology list, so other names are not shown.",
  approval:"Approval",author:"Written by",approver:"Approved by",approvedAt:"Approved on",note:"Decision note",replaces:"Replaces",
  versions:"Versions of this medicine",noVersions:"This is the only version of this medicine.",current:"This page",
  stock:"Stock in the pharmacy",stockDenied:"Pharmacy stock is shown to pharmacy staff only.",stockOff:"Pharmacy stock is not switched on at this hospital.",noStock:"The pharmacy holds no batch of this medicine.",
  available:"Available now",batch:"Batch",expiry:"Expiry",location:"Storage location",onHand:"On hand",reserved:"Reserved",batchStatus:"Batch status",notCounted:"Not counted",
  st_ACTIVE:"In use",st_QUARANTINED:"Quarantined",st_RECALLED:"Recalled",expired:"Expired",openStock:"Medication stock and expiry"},
 fr:{title:"Médicament",medicine:"Médicament",name:"Nom",nameEn:"Nom en anglais",nameFr:"Nom en français",code:"Code du produit",form:"Forme et dosage",route:"Voie",
  entry:"Entrée du formulaire",version:"Version",status:"Statut",use:"Usage et sécurité",permittedUse:"Usage autorisé",restrictions:"Restrictions",noRestrictions:"Aucune restriction n’est enregistrée pour ce médicament.",
  names:"Autres noms et classe",synonyms:"Autres noms",noSynonyms:"Aucun autre nom n’est enregistré.",family:"Classe",namesDenied:"Votre rôle ne peut pas lire la liste de terminologie : les autres noms ne sont pas affichés.",
  approval:"Approbation",author:"Rédigé par",approver:"Approuvé par",approvedAt:"Approuvé le",note:"Note de décision",replaces:"Remplace",
  versions:"Versions de ce médicament",noVersions:"C’est la seule version de ce médicament.",current:"Cette page",
  stock:"Stock de la pharmacie",stockDenied:"Le stock de la pharmacie n’est affiché qu’au personnel de la pharmacie.",stockOff:"Le stock de la pharmacie n’est pas activé dans cet établissement.",noStock:"La pharmacie ne détient aucun lot de ce médicament.",
  available:"Disponible maintenant",batch:"Lot",expiry:"Péremption",location:"Lieu de stockage",onHand:"En stock",reserved:"Réservé",batchStatus:"État du lot",notCounted:"Non compté",
  st_ACTIVE:"En service",st_QUARANTINED:"En quarantaine",st_RECALLED:"Rappelé",expired:"Périmé",openStock:"Stock et péremption des médicaments"},
};
type Entry=Row&{id?:string;entryKey?:string;versionNo?:number;productVersionId?:string;productCode?:string;formulation?:string;route?:string;permittedUse?:string;
 restrictions?:unknown;status?:string;supersedesId?:string|null;authorId?:string;approverId?:string|null;approvedAt?:string|null;decisionNote?:string|null;history?:unknown};
const SEGMENT=/^[A-Za-z0-9._-]{1,64}$/;
const STATUS_TONE:Record<string,Tone|undefined>={APPROVED:"good",SUBMITTED:"info",DRAFT:"info",REJECTED:"urgent",WITHDRAWN:"warning",SUPERSEDED:"warning"};
/** Route codes are stored in capitals without spaces; they are shown as words. */
const words=(v:unknown)=>{const t=s(v).replace(/[_.-]+/g," ").trim().toLowerCase();return t?t.charAt(0).toUpperCase()+t.slice(1):"";};
const today=()=>new Date().toISOString().slice(0,10);

/** One medicine of the formulary: its versions, code and pharmacy stock. */
export function MedicineDetail({entryId}:{entryId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const profile=useFacilityProfile();
 const when=useWhen(),who=useWho();
 const sidebar=useSidebarRoutes();
 const may=(path:string)=>!sidebar.length||sidebar.includes(path);
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Entry>("/api/content/proxy/formulary/"+id);
  return r.ok&&s(r.data.id).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(entryId,load);
 const e=state.kind==="ready"?state.data:null;
 const key=s(e?.entryKey),code=s(e?.productCode),version=s(e?.productVersionId).toLowerCase();
 // The display names and the other versions come from the formulary list, searched by the entry key.
 const readVersions=useCallback(()=>readJson<{items?:unknown}>("/api/content/proxy/formulary?size=100&q="+encodeURIComponent(key)),[key]);
 const versionsPart=usePart(SEGMENT.test(key),readVersions);
 const readConcept=useCallback(()=>readJson<Row>("/api/content/proxy/code-system-versions/"+version+"/concepts/"+code),[version,code]);
 const conceptOn=/^[a-f0-9-]{36}$/.test(version)&&SEGMENT.test(code)&&!code.includes("..");
 const conceptPart=usePart(conceptOn,readConcept);
 const readStock=useCallback(()=>readJson<unknown>("/api/pharmacy/proxy/stock"),[]);
 const stockPart=usePart(Boolean(code),readStock);

 const versions=SEGMENT.test(key)&&versionsPart.kind==="ready"?rows(versionsPart.data.items).filter(v=>s(v.entryKey)===key).sort((a,b)=>Number(b.versionNo)-Number(a.versionNo)):[];
 const self=versions.find(v=>s(v.id).toLowerCase()===entryId);
 const concept=conceptOn&&conceptPart.kind==="ready"?conceptPart.data:null;
 const nameEn=s(self?.productDisplayEn)||s(concept?.displayEn),nameFr=s(self?.productDisplayFr)||s(concept?.displayFr);
 const name=(lang==="fr"?nameFr||nameEn:nameEn||nameFr)||code;
 const restrictions=Array.isArray(e?.restrictions)?e.restrictions.map(s).filter(Boolean):[];
 const day=today();
 const stock=useMemo(()=>stockPart.kind==="ready"?stockForProduct(stockPart.data,code,day):{batches:[],totals:[]},[stockPart,code,day]);
 const statusWord=(v:unknown)=>enumLabel(lang,"formulary",s(v)||null);
 const synonyms=Array.isArray(concept?.synonyms)?concept.synonyms.map(s).filter(Boolean):[];
 const family=rows(concept?.ancestors).map(a=>s(lang==="fr"?a.displayFr||a.displayEn:a.displayEn||a.displayFr)).filter(Boolean).reverse().join(" › ");
 const partFailed=(f:Failure,denied:string,off?:string)=>f==="denied"?<StateMessage kind="denied" message={denied} lang={lang}/>
  :f==="off"&&off?<StateMessage kind="unavailable" message={off} lang={lang}/>
  :<StateMessage kind="unavailable" message={d.sectionFailed} lang={lang}/>;

 return <RecordPage kind="medicine" wrap={Dw5} title={x.title} lead={e?name:undefined} state={state} onRetry={()=>void reload()}>
  {e&&<>
   <Facts title={x.medicine} icon={BookOpen} facts={[
    {label:x.name,value:name},
    {label:x.form,value:sellingUnitLabel(s(e.formulation),lang)},
    {label:x.route,value:words(e.route)},
    {label:x.status,value:<Badge tone={STATUS_TONE[s(e.status)]}>{statusWord(e.status)}</Badge>},
    {label:x.code,value:code},
    {label:x.entry,value:key?key+" · "+x.version+" "+s(e.versionNo):""},
   ]}/>
   <Panel title={x.use} icon={ShieldAlert}>
    <dl className={css.facts}>
     <div><dt>{x.permittedUse}</dt><dd><p className={css.text}>{s(e.permittedUse)||<span className={css.empty}>{d.notRecorded}</span>}</p></dd></div>
     <div><dt>{x.restrictions}</dt><dd>{restrictions.length?<ul className={css.stack}>{restrictions.map((r,i)=><li key={i} className={css.text}>{r}</li>)}</ul>:<span className={css.empty}>{x.noRestrictions}</span>}</dd></div>
    </dl>
   </Panel>
   <Panel title={x.names} icon={Tags}>
    {conceptOn&&conceptPart.kind==="loading"?<StateMessage kind="loading" message={d.loading} lang={lang}/>
     :conceptOn&&conceptPart.kind==="failed"?partFailed(conceptPart.failure,x.namesDenied)
     :<dl className={css.facts}>
      <div><dt>{x.nameEn}</dt><dd>{nameEn||<span className={css.empty}>{d.notRecorded}</span>}</dd></div>
      <div><dt>{x.nameFr}</dt><dd>{nameFr||<span className={css.empty}>{d.notRecorded}</span>}</dd></div>
      <div><dt>{x.synonyms}</dt><dd>{synonyms.length?synonyms.join(", "):<span className={css.empty}>{x.noSynonyms}</span>}</dd></div>
      <div><dt>{x.family}</dt><dd>{family||<span className={css.empty}>{d.notRecorded}</span>}</dd></div>
     </dl>}
   </Panel>
   <Panel title={x.stock} icon={Package} action={may(screenPath("M13-S06"))?<RecordLink href={screenPath("M13-S06")} label={x.openStock}/>:undefined}>
    {stockPart.kind==="loading"?<StateMessage kind="loading" message={d.loading} lang={lang}/>
     :stockPart.kind==="failed"?partFailed(stockPart.failure,x.stockDenied,x.stockOff)
     :!stock.batches.length?<StateMessage kind="empty" message={x.noStock} lang={lang}/>
     :<div className={css.stack}>
      <dl className={css.facts}>{stock.totals.length?stock.totals.map(t=><div key={t.unit}><dt>{x.available}</dt><dd><strong>{t.available} {t.unit}</strong></dd></div>)
       :<div><dt>{x.available}</dt><dd><strong>0</strong></dd></div>}</dl>
      <RecordRows caption={x.stock} rows={stock.batches} rowKey={b=>s(b.batchId)+s(b.locationCode)} columns={[
       {key:"batch",label:x.batch,primary:true,render:b=>s(b.batchNo)||d.notRecorded},
       {key:"expiry",label:x.expiry,time:true,render:b=>showDay(b.expiryDate,profile.values.dateFormat)||d.notRecorded},
       {key:"location",label:x.location,render:b=>s(b.locationCode)||d.notRecorded},
       {key:"onHand",label:x.onHand,render:b=>b.onHand==null?"—":s(b.onHand)+" "+s(b.unit)},
       {key:"reserved",label:x.reserved,render:b=>b.reserved==null?"—":s(b.reserved)+" "+s(b.unit)},
       {key:"available",label:x.available,render:b=>usableBatch(b,day)?(b.available==null?"—":s(b.available)+" "+s(b.unit)):x.notCounted},
       {key:"status",label:x.batchStatus,render:b=>s(b.status)==="ACTIVE"&&!usableBatch(b,day)?<Badge tone="urgent">{x.expired}</Badge>
        :<Badge tone={s(b.status)==="ACTIVE"?"good":"warning"}>{(x as Record<string,string>)["st_"+s(b.status)]??words(b.status)}</Badge>},
      ]}/>
     </div>}
   </Panel>
   <Facts title={x.approval} icon={UserCheck} facts={[
    {label:x.author,value:who(e.authorId)},
    {label:x.approver,value:e.approverId?who(e.approverId):""},
    {label:x.approvedAt,value:e.approvedAt?when(e.approvedAt):""},
    {label:x.note,value:s(e.decisionNote)},
    {label:x.replaces,value:e.supersedesId&&Number(e.versionNo)>1?x.version+" "+(Number(e.versionNo)-1):"",hidden:!e.supersedesId},
   ]}/>
   <Panel title={x.versions} icon={Layers}>
    {versionsPart.kind==="loading"&&SEGMENT.test(key)?<StateMessage kind="loading" message={d.loading} lang={lang}/>
     :SEGMENT.test(key)&&versionsPart.kind==="failed"?partFailed(versionsPart.failure,d.denied)
     :versions.length<=1?<StateMessage kind="empty" message={x.noVersions} lang={lang}/>
     :<RecordRows caption={x.versions} rows={versions} rowKey={v=>s(v.id)} columns={[
      {key:"version",label:x.version,primary:true,render:v=>x.version+" "+s(v.versionNo)},
      {key:"form",label:x.form,render:v=>s(v.formulation)||d.notRecorded},
      {key:"route",label:x.route,render:v=>words(v.route)||d.notRecorded},
      {key:"status",label:x.status,render:v=><Badge tone={STATUS_TONE[s(v.status)]}>{statusWord(v.status)}</Badge>},
      {key:"open",label:d.openRecord,action:true,render:v=>s(v.id).toLowerCase()===entryId?<span className={css.empty}>{x.current}</span>:<RecordLink href={recordPath("medicine",s(v.id))} label={d.openRecord}/>},
     ]}/>}
   </Panel>
   <Timeline events={rows(e.history).map(h=>({key:s(h.eventId),at:h.occurredAt,
    title:words(h.action)+(h.toStatus?": "+(h.fromStatus?statusWord(h.fromStatus)+" → ":"")+statusWord(h.toStatus):""),detail:who(h.actorId)}))}/>
   <Related links={[
    ...(may(screenPath("M30-S02"))?[{href:screenPath("M30-S02"),label:screenLabel("M30-S02",lang)}]:[]),
    ...(may(screenPath("M08-S01"))?[{href:screenPath("M08-S01"),label:screenLabel("M08-S01",lang)}]:[]),
    ...(may(screenPath("M13-S06"))?[{href:screenPath("M13-S06"),label:screenLabel("M13-S06",lang)}]:[]),
   ]}/>
  </>}
 </RecordPage>;
}
