"use client";
import {AppWindow,Archive,ArrowRightLeft,Check,CheckCheck,ChevronRight,CirclePause,Eye,Inbox,Package,Plus,Power,RefreshCw,RotateCcw,ShieldCheck,Upload,Users,X} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {api,uuid,code,hex,type Row} from "../../lib/integrations/client";
import {stateWord} from "../reliability/state-words";
import {RegistryPanel} from "./RegistryPanel";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {messageName,productName,refusal} from "./labels";
import actions from "../shared-pickers/actions.module.css";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {pickCode,useFacilityCodes} from "../../lib/settings/use-facility-codes";
import styles from "../../app/workforce/integrations/integrations.module.css";
import v24 from "./v24.module.css";

const NAV_ICONS={"M35-S01":Users,"M35-S02":Package,"M35-S03":AppWindow,"M35-S04":Inbox,"M35-S05":ArrowRightLeft,"M35-S06":RotateCcw};
function NavIcon({id}:{id:keyof typeof NAV_ICONS}){const Icon=NAV_ICONS[id];return <Icon className="icon-md" aria-hidden="true"/>;}
export type Screen="M35-S01"|"M35-S02"|"M35-S03"|"M35-S04"|"M35-S05"|"M35-S06";
type Locale="en"|"fr";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M35-S01",en:"Partner integration directory",fr:"Répertoire des partenaires"},
 {id:"M35-S02",en:"Developer API catalogue",fr:"Catalogue des API"},
 {id:"M35-S03",en:"Developer apps and credentials",fr:"Applications et identifiants développeur"},
 {id:"M35-S04",en:"Integration message monitor",fr:"Suivi des messages d'intégration"},
 {id:"M35-S05",en:"Mapping and contract validation",fr:"Validation des correspondances et contrats"},
 {id:"M35-S06",en:"Quarantine and replay review",fr:"Quarantaine et réexamen des reprises"}
];
const languages={
 en:{language:"Language",refresh:"Refresh",loading:"Loading",work:"Real scoped control-plane records",select:"Select",
  status:"Status",created:"Created",type:"Type",none:"No authorized records found.",
  code:"Partner code",partnerType:"Partner type",partner:"Partner (enabled)",proof:"External KYB proof reference",
  createPartner:"Register partner",verify:"Verify independent KYB",enable:"Enable verified partner",
  suspend:"Suspend",retire:"Retire",apiCode:"API code",apiVersion:"API version",
  digest:"Contract SHA-256",publish:"Publish reviewed API product",createApi:"Register API product",
  product:"API product (published)",appCode:"Developer application code",appRequest:"Request application",
  appApprove:"Approve application (no credentials)",source:"Source system",target:"Target system",
  mapCode:"Mapping code",mapVersion:"Mapping version",createMap:"Propose mapping",
  validate:"Validate mapping",approve:"Approve independently",event:"Event type",
  message:"Quarantined message",reviewMessage:"Accept independently reviewed metadata",
  replay:"Request controlled replay review",reason:"Reason code",reviewReplay:"Approve replay review only",
  denyReplay:"Deny replay",selected:"Selected record",more:"Record details",staff:"Staff member",
  error:"Action denied: ",done:"Server accepted this action.",invalid:"Check the marked fields.",pick:"Select a record in the list first.",choose:"Select",badCode:"Use 2 to 64 capital letters, digits or underscores, starting with a letter.",badDigest:"Enter 64 characters, digits 0-9 and letters a-f.",badVersion:"Use capital letters, digits, point, hyphen or underscore.",badProof:"Enter the proof reference exactly as issued by the verification office.",required:"Choose an entry.",codeHint:"Capital letters, digits and underscores.",record:"Record",noPartners:"No enabled partner yet.",noProducts:"No published API product yet.",noMessages:"No quarantined message.",recorded:"Recorded",
  session:"Hospital login required.",forbidden:"Your role cannot access these records.",
  unavailable:"Integration management service unavailable.",busy:"Saving",noIssue:"NO API SECRETS ARE ISSUED HERE.",
  noReplay:"Replay approval does not dispatch a network message.",
  warning:"This is an integration governance service. Production credentials, live network connectors, external message issuers and clinical interoperability require independent approval.",
  notCertified:"No real partner credential, clinical message delivery or replay has been executed."},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement",work:"Données réelles de gouvernance autorisées",select:"Sélectionner",
  status:"État",created:"Créé",type:"Type",none:"Aucun enregistrement autorisé.",
  code:"Code du partenaire",partnerType:"Type de partenaire",partner:"Partenaire (activé)",proof:"Référence de preuve KYB externe",
  createPartner:"Enregistrer le partenaire",verify:"Vérifier le KYB indépendant",enable:"Activer le partenaire vérifié",
  suspend:"Suspendre",retire:"Retirer",apiCode:"Code de l'API",apiVersion:"Version de l'API",
  digest:"Empreinte SHA-256 du contrat",publish:"Publier l'API approuvée",createApi:"Enregistrer l'API",
  product:"Produit API (publié)",appCode:"Code de l'application",appRequest:"Demander une application",
  appApprove:"Approuver sans identifiants",source:"Système source",target:"Système cible",
  mapCode:"Code de correspondance",mapVersion:"Version de correspondance",createMap:"Proposer la correspondance",
  validate:"Valider",approve:"Approuver indépendamment",event:"Type d'événement",
  message:"Message en quarantaine",reviewMessage:"Valider des métadonnées indépendantes",
  replay:"Demander une révision de reprise",reason:"Code du motif",reviewReplay:"Approuver la révision seulement",
  denyReplay:"Refuser la reprise",selected:"Sélection",more:"Détails",staff:"Membre du personnel",
  error:"Action refusée : ",done:"Le serveur a accepté l'action.",invalid:"Vérifiez les champs signalés.",pick:"Choisissez d’abord un enregistrement dans la liste.",choose:"Choisir",badCode:"2 à 64 majuscules, chiffres ou tirets bas, en commençant par une lettre.",badDigest:"Saisissez 64 caractères, chiffres 0-9 et lettres a-f.",badVersion:"Majuscules, chiffres, point, trait d’union ou tiret bas.",badProof:"Saisissez la référence de preuve exactement telle que délivrée par le service de vérification.",required:"Choisissez une entrée.",codeHint:"Majuscules, chiffres et tirets bas.",record:"Enregistrement",noPartners:"Aucun partenaire activé.",noProducts:"Aucun produit API publié.",noMessages:"Aucun message en quarantaine.",recorded:"Enregistré",
  session:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service de gouvernance indisponible.",busy:"Enregistrement",noIssue:"AUCUN SECRET API N'EST ÉMIS ICI.",
  noReplay:"Une approbation ne déclenche pas de reprise réseau.",
  warning:"Ce service contrôle l'intégration. Les identifiants de production, connecteurs, émetteurs de messages et transferts cliniques exigent une approbation indépendante.",
  notCertified:"Aucun identifiant réel, livraison clinique ou reprise réseau n'a été exécuté."}
} as const;
type Fields={partnerCode:string;partnerType:string;proofId:string;apiCode:string;
 apiVersion:string;contractSha256:string;partnerId:string;apiProductId:string;
 appCode:string;mapCode:string;mapVersion:string;sourceSystem:string;
 targetSystem:string;messageId:string;reasonCode:string};
const initial:Fields={partnerCode:"",partnerType:"HOSPITAL",proofId:"",apiCode:"",
 apiVersion:"V1",contractSha256:"",partnerId:"",apiProductId:"",appCode:"",
 mapCode:"",mapVersion:"V1",sourceSystem:"FHIR",targetSystem:"LIS",
 messageId:"",reasonCode:"TRANSIENT_FAILURE"};
// Display only: plain EN/FR labels for the record detail list (keys are never shown raw).
const FIELD_LABELS:Record<string,[string,string]>={
 id:["Reference","Référence"],status:["Status","État"],version:["Version","Version"],
 created_at:["Created","Créé"],updated_at:["Last changed","Dernière modification"],
 partner_code:["Partner code","Code du partenaire"],partner_type:["Partner type","Type de partenaire"],
 partner_id:["Partner","Partenaire"],proof_id:["Verification proof","Preuve de vérification"],
 api_code:["API code","Code de l'API"],api_version:["API version","Version de l'API"],
 api_product_id:["API product","Produit API"],contract_sha256:["Contract check","Contrôle du contrat"],
 app_code:["Application code","Code de l'application"],map_code:["Mapping code","Code de correspondance"],
 map_version:["Mapping version","Version de correspondance"],source_system:["Source system","Système source"],
 target_system:["Target system","Système cible"],message_id:["Message","Message"],
 reason_code:["Reason","Motif"],event_type:["Event type","Type d'événement"],
 facility_id:["Facility","Établissement"],tenant_id:["Organisation","Organisation"],
 created_by:["Created by","Créé par"],updated_by:["Changed by","Modifié par"],verified_by:["Verified by","Vérifié par"],
 approved_by:["Approved by","Approuvé par"],reviewed_by:["Reviewed by","Révisé par"],requested_by:["Requested by","Demandé par"],
 enabled_at:["Enabled","Activé"],verified_at:["Verified","Vérifié"],approved_at:["Approved","Approuvé"],
 reviewed_at:["Reviewed","Révisé"],published_at:["Published","Publié"],suspended_at:["Suspended","Suspendu"],retired_at:["Retired","Retiré"]
};
const fieldLabel=(k:string,lang:Locale)=>FIELD_LABELS[k]?.[lang==="fr"?1:0]??
 (k.replace(/_(id|at)$/,"").replaceAll("_"," ").replace(/^./,c=>c.toUpperCase()));
const fieldValue=(k:string,val:unknown,lang:Locale,recorded:string,names:Map<string,string>):string=>{
 if(val==null||val==="")return "—";
 const str=String(val);
 if(k==="status"||k==="partner_type"||k==="credential_status"||k==="direction")return stateWord(lang,str);
 if(/_at$/.test(k))return showTime(str,{seconds:true});
 // Staff, proofs and linked records are never shown as identifiers: a linked record is named when this screen knows it.
 if(/_by$/.test(k)||/_id$/.test(k))return names.get(str)??recorded;
 if(/sha256|hash/.test(k))return str.slice(0,12)+"…";
 return str;
};
const HIDDEN=["id","cell_id","facility_id","tenant_id","external_event_id"];
const VERSION=/^[A-Z0-9][A-Z0-9_.-]{0,63}$/;
const SETTINGS="/api/integrations/proxy/facility-settings";
const PARTNER_TYPES=["HOSPITAL","LABORATORY","PAYER","GOVERNMENT","VENDOR"];
export function IntegrationWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=languages[lang];
 const partnerTypes=useFacilityCodes(SETTINGS,"partner_types",PARTNER_TYPES,lang,c=>c);
 const [fields,setFields]=useState<Fields>(initial);
 const [rows,setRows]=useState<Row[]>([]);
 const [messageRows,setMessageRows]=useState<Row[]>([]);
 const [partnerRows,setPartnerRows]=useState<Row[]|null>(null);
 const [productRows,setProductRows]=useState<Row[]|null>(null);
 const [pickFailure,setPickFailure]=useState<ReadFailure|null>(null);
 const [tried,setTried]=useState<""|"form"|"proof">("");
 const [selected,setSelected]=useState<Row|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const current=screens.find(s=>s.id===screen)!;
 const table=screen==="M35-S01"?"partners":screen==="M35-S02"?"api_products":
  screen==="M35-S03"?"developer_apps":screen==="M35-S04"?"messages":
  screen==="M35-S05"?"mapping_versions":"replay_requests";
 const change=(field:keyof Fields)=>(value:string)=>setFields(s=>({...s,[field]:value}));
 const refresh=useCallback(async()=>{
  const result=await api<Row[]>("GET",table,{query:{limit:50}});
  if(!result.ok){
   setRows([]);setSelected(null);setNotice(result.error);
   setState(result.status===401?"signin":result.status===403?"forbidden":"error");
   return;
  }
  setRows(result.data);
  setSelected(previous=>result.data.find(x=>x.id===previous?.id)||null);
  if(screen==="M35-S06"){
   const messages=await api<Row[]>("GET","messages",{query:{limit:100}});
   if(messages.ok)setMessageRows(messages.data);else{
    setState(messages.status===403?"forbidden":"error");setNotice(messages.error);return;
   }
  }
  if(screen==="M35-S03"){
   const [partners,products]=await Promise.all([api<Row[]>("GET","partners",{query:{limit:100}}),api<Row[]>("GET","api_products",{query:{limit:100}})]);
   setPartnerRows(partners.ok?partners.data:null);setProductRows(products.ok?products.data:null);
   const bad=!partners.ok?partners:!products.ok?products:null;
   setPickFailure(bad?{status:bad.status,code:bad.error}:null);
  }
  setState("ready");
 },[table,screen]);
 useEffect(()=>{void refresh();},[refresh]);
 const run=async(path:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");
  try{
   const result=await api<{id:string;status:string;version:number}>("POST",path,{body});
   if(!result.ok){setNotice(t.error+refusal(result.error,lang));if(result.error==="stale_version")await refresh();return;}
   setTried("");setFields(f=>({...initial,partnerType:f.partnerType}));
   await refresh();setNotice(t.done+" ("+stateWord(lang,result.data.status)+")");
  }finally{setBusy(false);}
 };
 const errors:Partial<Record<keyof Fields,string>>={};
 const need=(k:keyof Fields,ok:boolean,message:string)=>{if(!ok)errors[k]=message;};
 if(screen==="M35-S01")need("partnerCode",code.test(fields.partnerCode),t.badCode);
 if(screen==="M35-S02"){need("apiCode",code.test(fields.apiCode),t.badCode);need("apiVersion",VERSION.test(fields.apiVersion),t.badVersion);need("contractSha256",hex.test(fields.contractSha256),t.badDigest);}
 if(screen==="M35-S03"){need("partnerId",uuid.test(fields.partnerId),t.required);need("apiProductId",uuid.test(fields.apiProductId),t.required);need("appCode",code.test(fields.appCode),t.badCode);}
 if(screen==="M35-S05"){need("mapCode",code.test(fields.mapCode),t.badCode);need("mapVersion",VERSION.test(fields.mapVersion),t.badVersion);need("sourceSystem",code.test(fields.sourceSystem),t.badCode);need("targetSystem",code.test(fields.targetSystem),t.badCode);need("contractSha256",hex.test(fields.contractSha256),t.badDigest);}
 if(screen==="M35-S06"){need("messageId",uuid.test(fields.messageId),t.required);need("reasonCode",code.test(fields.reasonCode),t.badCode);}
 const shownError=(k:keyof Fields)=>tried==="form"?errors[k]??null:null;
 const submit=()=>{
  setTried("form");setNotice("");
  if(Object.keys(errors).length){setNotice(t.invalid);return;}
  switch(screen){
   case "M35-S01":
    return void run("partners",{partnerCode:fields.partnerCode,partnerType:pickCode(partnerTypes,fields.partnerType)});
   case "M35-S02":
    return void run("api_products",{apiCode:fields.apiCode,apiVersion:fields.apiVersion,
      contractSha256:fields.contractSha256});
   case "M35-S03":
    return void run("developer_apps",{partnerId:fields.partnerId,
     apiProductId:fields.apiProductId,appCode:fields.appCode});
   case "M35-S05":
    return void run("mapping_versions",{mapCode:fields.mapCode,mapVersion:fields.mapVersion,
      contractSha256:fields.contractSha256,sourceSystem:fields.sourceSystem,
      targetSystem:fields.targetSystem});
   case "M35-S06":
    return void run("replay_requests",{messageId:fields.messageId,reasonCode:fields.reasonCode});
  }
 };
 const act=(command:string,proof=false,review?:boolean)=>{
  setNotice("");
  if(!selected){setNotice(t.pick);return;}
  if(proof&&!uuid.test(fields.proofId)){setTried("proof");setNotice(t.badProof);return;}
  const payload=review===undefined?{expectedVersion:selected.version,proofId:proof?fields.proofId:null}:
   {expectedVersion:selected.version,approve:review};
  void run(table+"/"+selected.id+"/"+command,payload);
 };
 const partnerName=(x:Row)=>x.partner_code+" · "+stateWord(lang,x.partner_type??"");
 const names=new Map<string,string>([
  ...(partnerRows??[]).map(x=>[x.id,partnerName(x)] as [string,string]),
  ...(productRows??[]).map(x=>[x.id,productName(x)] as [string,string]),
  ...messageRows.map(x=>[x.id,messageName(x)] as [string,string])]);
 const rowName=(x:Row)=>x.partner_code??(x.api_code?productName(x):undefined)??x.app_code??(x.map_code?x.map_code+" "+x.map_version:undefined)??
  (x.event_type?messageName(x):undefined)??(x.message_id?names.get(x.message_id):undefined)??(t.record+" · "+showTime(x.created_at));
 const rowType=(x:Row)=>x.partner_type?stateWord(lang,x.partner_type):x.map_code?x.source_system+" → "+x.target_system:x.reason_code??x.event_type??x.api_version??"—";
 const text=(k:keyof Fields,label:string,extra:{hint?:string;upper?:boolean;max?:number}={})=><Field label={label} lang={lang} required hint={extra.hint} error={shownError(k)}>
  <input autoComplete="off" spellCheck={false} maxLength={extra.max??64} value={fields[k]} onChange={e=>change(k)(extra.upper===false?e.target.value:e.target.value.toUpperCase())}/></Field>;
 const digest=<Field label={t.digest} lang={lang} required wide hint={t.badDigest} error={shownError("contractSha256")}>
  <input autoComplete="off" spellCheck={false} maxLength={64} value={fields.contractSha256} onChange={e=>change("contractSha256")(e.target.value.trim().toLowerCase())}/></Field>;
 const choose=(k:keyof Fields,label:string,options:{id:string;label:string}[],none:string,read:boolean)=><Field label={label} lang={lang} required
  hint={read&&!options.length?none:undefined} error={shownError(k)}>
  <select value={fields[k]} onChange={e=>change(k)(e.target.value)}><option value="">{t.choose}</option>
   {options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></Field>;
 const quarantined=messageRows.filter(m=>m.status==="QUARANTINED");
 return <section className={styles.root}>
  <div className={styles.head}><div>
   <h1 data-module-id="M35" data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning}>{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches d’intégration":"Integration tasks"}>{screens.map(s=>
   <Link data-screen-id={s.id} key={s.id} href={screenPath(s.id)}
    aria-current={screen===s.id?"page":undefined}><NavIcon id={s.id}/>{s[lang]}</Link>)}</nav>
  <div className={styles.head}><h2>{t.work}</h2>
   <button className={actions.secondary+" "+v24.secondary} disabled={busy} type="button" onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&<div className={styles.panel}>
   {!rows.length?<p role="status">{t.none}</p>:
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.status}</th><th>{t.created}</th><th>{t.type}</th></tr></thead>
     <tbody>{rows.map(x=><tr key={x.id}>
      <td><button className={v24.secondary} type="button" aria-pressed={selected?.id===x.id}
       onClick={()=>{setSelected(x);setNotice("");}}><ChevronRight aria-hidden="true"/>{rowName(x)}</button></td>
      <td>{stateWord(lang,x.status)}</td><td>{showTime(x.created_at,{seconds:true})}</td>
      <td>{rowType(x)}</td></tr>)}</tbody>
    </table></div>}
   {selected&&<details className={styles.details}><summary>{t.more}: {rowName(selected)}</summary>
    <dl>{Object.entries(selected).filter(([k])=>!HIDDEN.includes(k)).map(([k,v])=><div key={k}>
     <dt>{fieldLabel(k,lang)}</dt><dd>{fieldValue(k,v,lang,t.recorded,names)}</dd></div>)}</dl></details>}
  </div>}
  {state==="ready"&&screen!=="M35-S04"&&<div className={styles.panel}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={current[lang]} columns={2}>
     {screen==="M35-S01"&&<>
      {text("partnerCode",t.code,{hint:t.codeHint})}
      <Field label={t.partnerType} lang={lang} required><select value={pickCode(partnerTypes,fields.partnerType)}
       onChange={e=>change("partnerType")(e.target.value)}>
       {partnerTypes.map(s=>
        <option key={s.code} value={s.code}>{s.label}</option>)}</select></Field></>}
     {screen==="M35-S02"&&<>
      {text("apiCode",t.apiCode,{hint:t.codeHint})}
      {text("apiVersion",t.apiVersion)}
      {digest}</>}
     {screen==="M35-S03"&&<>
      {choose("partnerId",t.partner,(partnerRows??[]).filter(x=>x.status==="ENABLED").map(x=>({id:x.id,label:partnerName(x)})),t.noPartners,partnerRows!==null)}
      {choose("apiProductId",t.product,(productRows??[]).filter(x=>x.status==="PUBLISHED").map(x=>({id:x.id,label:productName(x)})),t.noProducts,productRows!==null)}
      {text("appCode",t.appCode,{hint:t.codeHint})}</>}
     {screen==="M35-S05"&&<>
      {text("mapCode",t.mapCode,{hint:t.codeHint})}
      {text("mapVersion",t.mapVersion)}
      {text("sourceSystem",t.source)}
      {text("targetSystem",t.target)}
      {digest}</>}
     {screen==="M35-S06"&&<>
      {choose("messageId",t.message,quarantined.map(m=>({id:m.id,label:messageName(m)})),t.noMessages,true)}
      {text("reasonCode",t.reason,{hint:t.codeHint})}</>}
    </FormSection>
    {pickFailure&&screen==="M35-S03"&&<UnreadList failure={pickFailure} reading={false}/>}
    <FormActions busy={busy} busyLabel={t.busy} primaryClassName={v24.primary} icon={screen==="M35-S06"?<RotateCcw aria-hidden="true"/>:<Plus aria-hidden="true"/>}
     primary={screen==="M35-S01"?t.createPartner:screen==="M35-S02"?t.createApi:screen==="M35-S03"?t.appRequest:screen==="M35-S05"?t.createMap:t.replay}/>
   </form>
   {screen==="M35-S01"&&selected&&<>
    {selected.status==="PENDING"&&<Field label={t.proof} lang={lang} required hint={t.badProof} error={tried==="proof"&&!uuid.test(fields.proofId)?t.badProof:null}>
     <input autoComplete="off" spellCheck={false} maxLength={36} value={fields.proofId} onChange={e=>change("proofId")(e.target.value.trim())}/></Field>}
    <div className={styles.actions}>
     {selected.status==="PENDING"&&<button className={v24.primary} disabled={busy} type="button"
      onClick={()=>act("verify",true)}><ShieldCheck aria-hidden="true"/>{t.verify}</button>}
     {selected.status==="VERIFIED"&&<button className={v24.primary} disabled={busy} type="button"
      onClick={()=>act("enable")}><Power aria-hidden="true"/>{t.enable}</button>}
     {selected.status==="ENABLED"&&<button className={v24.secondary} disabled={busy} type="button"
      onClick={()=>act("suspend")}><CirclePause aria-hidden="true"/>{t.suspend}</button>}
     {selected.status==="SUSPENDED"&&<button className={v24.secondary} disabled={busy} type="button"
      onClick={()=>act("retire")}><Archive aria-hidden="true"/>{t.retire}</button>}
    </div></>}
   {screen==="M35-S02"&&selected?.status==="DRAFT"&&<button className={v24.primary} disabled={busy} type="button"
    onClick={()=>act("publish")}><Upload aria-hidden="true"/>{t.publish}</button>}
   {screen==="M35-S03"&&<>
    <p className={styles.warning}>{t.noIssue}</p>
    {selected?.status==="REQUESTED"&&<button className={v24.primary} disabled={busy} type="button"
     onClick={()=>act("approve")}><Check aria-hidden="true"/>{t.appApprove}</button>}
    {selected?.status==="APPROVED"&&<button className={v24.secondary} disabled={busy} type="button"
     onClick={()=>act("suspend")}><CirclePause aria-hidden="true"/>{t.suspend}</button>}
   </>}
   {screen==="M35-S05"&&<div className={styles.actions}>
    {selected?.status==="DRAFT"&&<button className={v24.primary} disabled={busy} type="button"
     onClick={()=>act("validate")}><CheckCheck aria-hidden="true"/>{t.validate}</button>}
    {selected?.status==="VALIDATED"&&<button className={v24.primary} disabled={busy} type="button"
     onClick={()=>act("approve")}><Check aria-hidden="true"/>{t.approve}</button>}
   </div>}
   {screen==="M35-S06"&&<>
    <h2>{t.message}</h2>{!quarantined.length?<p role="status">{t.noMessages}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.event}</th><th>{t.status}</th></tr></thead>
     <tbody>{quarantined.map(m=><tr key={m.id}>
      <td><button className={actions.secondary+" "+v24.secondary} type="button" aria-pressed={fields.messageId===m.id} onClick={()=>change("messageId")(m.id)}><ChevronRight aria-hidden="true"/>{showTime(m.created_at,{seconds:true})}</button></td>
      <td>{m.event_type}</td><td>{stateWord(lang,m.status)}</td></tr>)}</tbody>
    </table></div>}
    {selected?.status==="REQUESTED"&&<div className={styles.actions}>
     <button className={v24.primary} disabled={busy} type="button" onClick={()=>act("review",false,true)}><Check aria-hidden="true"/>{t.reviewReplay}</button>
     <button className={v24.secondary} disabled={busy} type="button" onClick={()=>act("review",false,false)}><X aria-hidden="true"/>{t.denyReplay}</button>
    </div>}
    <p className={styles.warning}>{t.noReplay}</p>
   </>}
  </div>}
  {state==="ready"&&screen==="M35-S04"&&<div className={styles.panel}>
   <p className={styles.warning}>{t.warning}</p>
   {selected?.status==="QUARANTINED"&&<button className={v24.primary} disabled={busy} type="button"
    onClick={()=>act("review")}><Eye aria-hidden="true"/>{t.reviewMessage}</button>}
  </div>}
  {state==="ready"&&screen==="M35-S01"&&<ModuleSettingsPanel base={SETTINGS} lang={lang}/>}
  {screen==="M35-S04"&&<RegistryPanel lang={lang}/>}
  {state==="ready"&&(notice.startsWith(t.done)?<p className={styles.notice} role="status" aria-live="polite">{notice}</p>:<FormError message={notice}/>)}
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
