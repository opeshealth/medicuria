"use client";
/** Partners, published interfaces, applications and messages exchanged with other organisations. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {Archive,Check,CheckCheck,CirclePause,Eye,LogIn,Plus,Power,RefreshCw,RotateCcw,ShieldCheck,Upload,X,type LucideIcon} from "lucide-react";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useState} from "react";
import {api,uuid,code,hex,type Row} from "../../lib/integrations/client";
import {RegistryPanel} from "./RegistryPanel";
import {refusedWith} from "../../lib/clinical/server-message";
import {Badge,Button,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,SearchFilterBar,StateMessage,TabList,TabPanel,WorklistTable,useConfirmDialog,type Column} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {messageName,personName,productName,refusal,statusTone,word} from "./labels";
import {useStaffNames,type StaffList} from "../notes/use-staff-names";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {pickCode,useFacilityCodes} from "../../lib/settings/use-facility-codes";
import styles from "../../app/workforce/integrations/integrations.module.css";

export type Screen="M35-S01"|"M35-S02"|"M35-S03"|"M35-S04"|"M35-S05"|"M35-S06";
type Locale="en"|"fr";
// One line under the page title: what the list is and what a decision here does.
const LEADS:Record<Screen,[string,string]>={
 "M35-S01":["Organisations this hospital exchanges data with. A second person checks a partner before it is switched on.","Organisations avec lesquelles cet hôpital échange des données. Une seconde personne contrôle un partenaire avant son activation."],
 "M35-S02":["Data services offered to partners. A service is published after review.","Services de données proposés aux partenaires. Un service est publié après revue."],
 "M35-S03":["Partner applications asking to use a published service. Approving here issues no access key.","Applications partenaires demandant un service publié. Une approbation ici ne délivre aucune clé d’accès."],
 "M35-S04":["Messages exchanged with partners, their delivery, and those held for review.","Messages échangés avec les partenaires, leur remise et ceux retenus pour revue."],
 "M35-S05":["How partner fields match hospital fields. A second person approves each version.","Correspondance entre les champs des partenaires et ceux de l’hôpital. Une seconde personne approuve chaque version."],
 "M35-S06":["Messages held back and requests to send them again. Approving a request sends nothing by itself.","Messages retenus et demandes de renvoi. Approuver une demande n’envoie rien en soi."]
};
const languages={
 en:{language:"Language",refresh:"Refresh",loading:"Loading the list",work:"Records",all:"All",search:"Search by name or type",name:"Name",
  status:"Status",created:"Created",type:"Type",none:"Nothing has been recorded here yet.",noMatch:"Nothing matches the search or the status chosen.",
  code:"Partner code",partnerType:"Partner type",partner:"Partner (switched on)",proof:"Verification proof reference",
  createPartner:"Register partner",verify:"Verify partner identity",enable:"Switch partner on",
  suspend:"Suspend",resume:"Switch partner on again",retire:"Retire",apiCode:"Service code",apiVersion:"Service version",
  digest:"Contract checksum (SHA-256)",publish:"Publish reviewed service",createApi:"Register data service",
  product:"Data service (published)",appCode:"Application code",appRequest:"Request application",
  appApprove:"Approve application",source:"Source system",target:"Target system",
  mapCode:"Mapping code",mapVersion:"Mapping version",createMap:"Propose mapping",
  validate:"Check mapping",approve:"Approve as second person",
  message:"Message held for review",reviewMessage:"Accept after review",
  replay:"Ask to send again",reason:"Reason code",reviewReplay:"Approve sending again",
  denyReplay:"Refuse sending again",confirmOn:"{action}: {name}? The decision is recorded with your name.",
  error:"Not done: ",done:"Saved.",invalid:"Check the marked fields.",choose:"Select",badCode:"Use 2 to 64 capital letters, digits or underscores, starting with a letter.",badDigest:"Enter 64 characters, digits 0-9 and letters a-f.",badVersion:"Use capital letters, digits, point, hyphen or underscore.",badProof:"Enter the proof reference exactly as issued by the verification office.",required:"Choose an entry.",codeHint:"Capital letters, digits and underscores.",record:"Record",noPartners:"No partner is switched on yet.",noProducts:"No data service is published yet.",noMessages:"No message is held for review.",recorded:"Recorded",
  session:"Sign in with your hospital account to see this list.",signIn:"Sign in",forbidden:"Your role cannot see these records. Ask an administrator if you need them.",
  unavailable:"The list could not be loaded. Nothing was changed.",busy:"Saving"},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement de la liste",work:"Enregistrements",all:"Tous",search:"Rechercher par nom ou type",name:"Nom",
  status:"État",created:"Créé",type:"Type",none:"Rien n’a encore été enregistré ici.",noMatch:"Rien ne correspond à la recherche ou à l’état choisi.",
  code:"Code du partenaire",partnerType:"Type de partenaire",partner:"Partenaire (activé)",proof:"Référence de la preuve de vérification",
  createPartner:"Enregistrer le partenaire",verify:"Vérifier l’identité du partenaire",enable:"Activer le partenaire",
  suspend:"Suspendre",resume:"Réactiver le partenaire",retire:"Retirer",apiCode:"Code du service",apiVersion:"Version du service",
  digest:"Empreinte du contrat (SHA-256)",publish:"Publier le service revu",createApi:"Enregistrer le service de données",
  product:"Service de données (publié)",appCode:"Code de l’application",appRequest:"Demander une application",
  appApprove:"Approuver l’application",source:"Système source",target:"Système cible",
  mapCode:"Code de correspondance",mapVersion:"Version de correspondance",createMap:"Proposer la correspondance",
  validate:"Contrôler la correspondance",approve:"Approuver en seconde personne",
  message:"Message retenu pour revue",reviewMessage:"Accepter après revue",
  replay:"Demander le renvoi",reason:"Code du motif",reviewReplay:"Approuver le renvoi",
  denyReplay:"Refuser le renvoi",confirmOn:"{action} : {name} ? La décision est enregistrée avec votre nom.",
  error:"Non effectué : ",done:"Enregistré.",invalid:"Vérifiez les champs signalés.",choose:"Choisir",badCode:"2 à 64 majuscules, chiffres ou tirets bas, en commençant par une lettre.",badDigest:"Saisissez 64 caractères, chiffres 0-9 et lettres a-f.",badVersion:"Majuscules, chiffres, point, trait d’union ou tiret bas.",badProof:"Saisissez la référence de preuve exactement telle que délivrée par le service de vérification.",required:"Choisissez une entrée.",codeHint:"Majuscules, chiffres et tirets bas.",record:"Enregistrement",noPartners:"Aucun partenaire activé.",noProducts:"Aucun service de données publié.",noMessages:"Aucun message retenu pour revue.",recorded:"Enregistré",
  session:"Connectez-vous avec votre compte hospitalier pour voir cette liste.",signIn:"Se connecter",forbidden:"Votre rôle ne permet pas de voir ces enregistrements. Adressez-vous à un administrateur si nécessaire.",
  unavailable:"La liste n’a pas pu être chargée. Rien n’a été modifié.",busy:"Enregistrement"}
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
 version:["Version","Version"],
 created_at:["Created","Créé"],updated_at:["Last changed","Dernière modification"],
 partner_code:["Partner code","Code du partenaire"],partner_type:["Partner type","Type de partenaire"],
 partner_id:["Partner","Partenaire"],proof_id:["Verification proof","Preuve de vérification"],
 api_code:["Service code","Code du service"],api_version:["Service version","Version du service"],
 api_product_id:["Data service","Service de données"],contract_sha256:["Contract checksum","Empreinte du contrat"],
 app_code:["Application code","Code de l’application"],map_code:["Mapping code","Code de correspondance"],
 map_version:["Mapping version","Version de correspondance"],source_system:["Source system","Système source"],
 target_system:["Target system","Système cible"],message_id:["Message","Message"],
 payload_sha256:["Content checksum","Empreinte du contenu"],credential_status:["Access key","Clé d’accès"],received_by:["Received by","Reçu par"],
 reason_code:["Reason","Motif"],event_type:["Message type","Type de message"],direction:["Direction","Sens"],
 created_by:["Created by","Créé par"],updated_by:["Changed by","Modifié par"],verified_by:["Verified by","Vérifié par"],
 approved_by:["Approved by","Approuvé par"],reviewed_by:["Reviewed by","Revu par"],requested_by:["Requested by","Demandé par"],
 enabled_at:["Switched on","Activé"],verified_at:["Verified","Vérifié"],approved_at:["Approved","Approuvé"],
 reviewed_at:["Reviewed","Revu"],published_at:["Published","Publié"],suspended_at:["Suspended","Suspendu"],retired_at:["Retired","Retiré"]
};
const fieldLabel=(k:string,lang:Locale)=>FIELD_LABELS[k]?.[lang==="fr"?1:0]??
 (k.replace(/_(id|at)$/,"").replaceAll("_"," ").replace(/^./,c=>c.toUpperCase()));
const fieldValue=(k:string,val:unknown,lang:Locale,recorded:string,names:Map<string,string>,staff:StaffList):string=>{
 if(val==null||val==="")return "—";
 const str=String(val);
 if(k==="partner_type"||k==="credential_status"||k==="direction"||k==="reason_code")return word(lang,str);
 if(/_at$/.test(k))return showTime(str,{seconds:true});
 // People are shown by name. A linked record is named when this screen knows it; an identifier or checksum is never shown.
 if(/_by$/.test(k))return personName(staff,str,lang);
 if(/_id$/.test(k))return names.get(str)??recorded;
 if(/sha256|hash/.test(k))return recorded;
 return str;
};
const HIDDEN=["id","status","cell_id","facility_id","tenant_id","external_event_id"];
const VERSION=/^[A-Z0-9][A-Z0-9_.-]{0,63}$/;
const SETTINGS="/api/integrations/proxy/facility-settings";
const PARTNER_TYPES=["HOSPITAL","LABORATORY","PAYER","GOVERNMENT","VENDOR"];
type RecordAction={key:string;label:string;icon:LucideIcon;command:string;proof?:boolean;review?:boolean;danger?:boolean};
export function IntegrationWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=languages[lang];
 const staff=useStaffNames();
 const {ask,dialog}=useConfirmDialog(lang);
 const partnerTypes=useFacilityCodes(SETTINGS,"partner_types",PARTNER_TYPES,lang,c=>word(lang,c));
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
 const [saved,setSaved]=useState("");
 const [busy,setBusy]=useState(false);
 const [tab,setTab]=useState("all");
 const [query,setQuery]=useState("");
 const table=screen==="M35-S01"?"partners":screen==="M35-S02"?"api_products":
  screen==="M35-S03"?"developer_apps":screen==="M35-S04"?"messages":
  screen==="M35-S05"?"mapping_versions":"replay_requests";
 const change=(field:keyof Fields)=>(value:string)=>setFields(s=>({...s,[field]:value}));
 const refresh=useCallback(async()=>{
  const result=await api<Row[]>("GET",table,{query:{limit:50}});
  if(!result.ok){
   if(result.status===401){setState(stayOpen("ready","signin"));return;}
   setRows([]);setSelected(null);
   setState(result.status===403?"forbidden":"error");
   return;
  }
  setRows(result.data);
  setSelected(previous=>result.data.find(x=>x.id===previous?.id)||null);
  if(screen==="M35-S06"){
   const messages=await api<Row[]>("GET","messages",{query:{limit:100}});
   if(messages.ok)setMessageRows(messages.data);else{
    setState(messages.status===403?"forbidden":"error");return;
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
 useAutoRefresh(refresh,!busy&&state!=="signin"&&state!=="forbidden");
 /** The create form of the page: open in front of the list, from the button of the page head. */
 const [creating,setCreating]=useState(false);
 const run=async(path:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");setSaved("");
  try{
   const result=await api<{id:string;status:string;version:number}>("POST",path,{body});
   if(!result.ok){setNotice(refusedWith(t.error,result.error,refusal(result.error,lang)));if(result.error==="stale_version")await refresh();return;}
   setTried("");setFields(f=>({...initial,partnerType:f.partnerType}));setCreating(false);
   await refresh();setSaved(t.done+" ("+word(lang,result.data.status)+")");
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
  setTried("form");setNotice("");setSaved("");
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
 const partnerName=(x:Row)=>x.partner_code+" · "+word(lang,x.partner_type??"");
 const names=new Map<string,string>([
  ...(partnerRows??[]).map(x=>[x.id,partnerName(x)] as [string,string]),
  ...(productRows??[]).map(x=>[x.id,productName(x)] as [string,string]),
  ...messageRows.map(x=>[x.id,messageName(x)] as [string,string])]);
 const rowName=(x:Row):string=>x.partner_code??(x.api_code?productName(x):undefined)??x.app_code??(x.map_code?x.map_code+" "+x.map_version:undefined)??
  (x.event_type?messageName(x):undefined)??(x.message_id?names.get(x.message_id):undefined)??(t.record+" · "+showTime(x.created_at));
 const rowType=(x:Row):string=>x.partner_type?word(lang,x.partner_type):x.map_code?x.source_system+" → "+x.target_system:x.reason_code?word(lang,x.reason_code):x.event_type??x.api_version??"—";
 /** Every decision on a record is confirmed in a dialog that names the record. */
 const act=async(a:RecordAction)=>{
  setNotice("");setSaved("");
  if(!selected)return;
  if(a.proof&&!uuid.test(fields.proofId)){setTried("proof");setNotice(t.badProof);return;}
  const ok=await ask({title:a.label,message:t.confirmOn.replace("{action}",a.label).replace("{name}",rowName(selected)),confirmLabel:a.label,tone:a.danger?"danger":"primary"});
  if(!ok)return;
  const body=a.review===undefined?{expectedVersion:selected.version,proofId:a.proof?fields.proofId:null}:
   {expectedVersion:selected.version,approve:a.review};
  void run(table+"/"+selected.id+"/"+a.command,body);
 };
 const st=selected?.status;
 const recordActions:RecordAction[]=!selected?[]:
  screen==="M35-S01"?(st==="PENDING"?[{key:"verify",label:t.verify,icon:ShieldCheck,command:"verify",proof:true}]:
   st==="VERIFIED"?[{key:"enable",label:t.enable,icon:Power,command:"enable"}]:
   st==="ENABLED"?[{key:"suspend",label:t.suspend,icon:CirclePause,command:"suspend",danger:true}]:
   st==="SUSPENDED"?[{key:"resume",label:t.resume,icon:Power,command:"enable"},{key:"retire",label:t.retire,icon:Archive,command:"retire",danger:true}]:[]):
  screen==="M35-S02"?(st==="DRAFT"?[{key:"publish",label:t.publish,icon:Upload,command:"publish"}]:[]):
  screen==="M35-S03"?(st==="REQUESTED"?[{key:"approve",label:t.appApprove,icon:Check,command:"approve"}]:
   st==="APPROVED"?[{key:"suspend",label:t.suspend,icon:CirclePause,command:"suspend",danger:true}]:[]):
  screen==="M35-S04"?(st==="QUARANTINED"?[{key:"review",label:t.reviewMessage,icon:Eye,command:"review"}]:[]):
  screen==="M35-S05"?(st==="DRAFT"?[{key:"validate",label:t.validate,icon:CheckCheck,command:"validate"}]:
   st==="VALIDATED"?[{key:"approve",label:t.approve,icon:Check,command:"approve"}]:[]):
  (st==="REQUESTED"?[{key:"yes",label:t.reviewReplay,icon:Check,command:"review",review:true},
   {key:"no",label:t.denyReplay,icon:X,command:"review",review:false,danger:true}]:[]);
 const text=(k:keyof Fields,label:string,extra:{hint?:string;upper?:boolean;max?:number}={})=><Field label={label} lang={lang} required hint={extra.hint} error={shownError(k)}>
  <input autoComplete="off" spellCheck={false} maxLength={extra.max??64} value={fields[k]} onChange={e=>change(k)(extra.upper===false?e.target.value:e.target.value.toUpperCase())}/></Field>;
 const digest=<Field label={t.digest} lang={lang} required wide hint={t.badDigest} error={shownError("contractSha256")}>
  <input autoComplete="off" spellCheck={false} maxLength={64} value={fields.contractSha256} onChange={e=>change("contractSha256")(e.target.value.trim().toLowerCase())}/></Field>;
 const choose=(k:keyof Fields,label:string,options:{id:string;label:string}[],none:string,read:boolean)=><Field label={label} lang={lang} required
  hint={read&&!options.length?none:undefined} error={shownError(k)}>
  <select value={fields[k]} onChange={e=>change(k)(e.target.value)}><option value="">{t.choose}</option>
   {options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></Field>;
 const quarantined=messageRows.filter(m=>m.status==="QUARANTINED");
 const statuses=[...new Set(rows.map(x=>x.status))];
 const active=statuses.includes(tab)?tab:"all";
 const needle=query.trim().toLowerCase();
 const visible=rows.filter(x=>(active==="all"||x.status===active)&&(!needle||(rowName(x)+" "+rowType(x)).toLowerCase().includes(needle)));
 const columns:Column<Row>[]=[
  {key:"name",label:t.name,render:x=><button className={"button-secondary "+styles.pick} type="button" data-record-id={x.id} aria-pressed={selected?.id===x.id}
   onClick={()=>{setSelected(x);setNotice("");setSaved("");}}><Eye aria-hidden="true"/>{rowName(x)}</button>},
  {key:"status",label:t.status,render:x=><Badge tone={statusTone(x.status)}>{word(lang,x.status)}</Badge>},
  {key:"created",label:t.created,render:x=>showTime(x.created_at,{seconds:true})},
  {key:"type",label:t.type,render:x=>rowType(x)}];
 const formTitle=screen==="M35-S01"?t.createPartner:screen==="M35-S02"?t.createApi:screen==="M35-S03"?t.appRequest:screen==="M35-S05"?t.createMap:t.replay;
 return <section className={styles.page} lang={lang} aria-labelledby="m35-heading" data-module-id="M35" data-screen-id={screen}>
  <div className={styles.head}>
   <div><h1 id="m35-heading">{screenLabel(screen,lang)}</h1><p className={styles.lead}>{LEADS[screen][lang==="fr"?1:0]}</p></div>
   <div className={styles.toolbar}>
    <OutsideShell><select value={lang} aria-label={t.language} onChange={e=>setLang(e.target.value as Locale)}>
     <option value="en">English</option><option value="fr">Français</option></select></OutsideShell>
    {/* Page action: in the page head, filled; its form opens in front of the list. */}
    {state==="ready"&&screen!=="M35-S04"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice("");setSaved("");setCreating(true);}}>
     {screen==="M35-S06"?<RotateCcw aria-hidden="true"/>:<Plus aria-hidden="true"/>}{formTitle}</button>}
    {state==="ready"&&<Button icon={RefreshCw} disabled={busy} onClick={()=>void refresh()}>{t.refresh}</Button>}
   </div>
  </div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.session} action={<a href="/login"><LogIn aria-hidden="true" className="icon-md"/> {t.signIn}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden}/>}
  {state==="error"&&<StateMessage kind="error" message={t.unavailable} onRetry={()=>void refresh()} lang={lang}/>}
  {state==="ready"&&<Panel title={t.work}>
   <div className={styles.stack}>
    <SearchFilterBar query={query} onQueryChange={setQuery} placeholder={t.search} lang={lang} totalCount={rows.length} filteredCount={visible.length}/>
    <TabList idPrefix="m35-status" label={t.status} active={active} onChange={setTab}
     tabs={[{key:"all",label:t.all,count:rows.length},...statuses.map(s=>({key:s,label:word(lang,s),count:rows.filter(x=>x.status===s).length,urgent:s==="QUARANTINED"}))]}/>
    <TabPanel idPrefix="m35-status" tabKey={active} active>
     <WorklistTable caption={t.work} columns={columns} rows={visible} rowKey={x=>x.id}
      state={visible.length?undefined:{kind:"empty",message:rows.length?t.noMatch:t.none}}/>
    </TabPanel>
   </div>
  </Panel>}
  {state==="ready"&&selected&&<Panel title={rowName(selected)} action={<Badge tone={statusTone(selected.status)}>{word(lang,selected.status)}</Badge>}>
   <div className={styles.stack} data-record-panel="">
    <dl className={styles.values}>{Object.entries(selected).filter(([k])=>!HIDDEN.includes(k)).map(([k,v])=><div key={k}>
     <dt>{fieldLabel(k,lang)}</dt><dd>{fieldValue(k,v,lang,t.recorded,names,staff)}</dd></div>)}</dl>
    {screen==="M35-S01"&&selected.status==="PENDING"&&<Field label={t.proof} lang={lang} required hint={t.badProof} error={tried==="proof"&&!uuid.test(fields.proofId)?t.badProof:null}>
     <input autoComplete="off" spellCheck={false} maxLength={36} value={fields.proofId} onChange={e=>change("proofId")(e.target.value.trim())}/></Field>}
    {recordActions.length>0&&<div className={styles.actions}>{recordActions.map(a=>
     <Button key={a.key} icon={a.icon} variant={a.danger?"danger":"secondary"} disabled={busy} onClick={()=>void act(a)}>{a.label}</Button>)}</div>}
   </div>
  </Panel>}
  {state==="ready"&&screen!=="M35-S04"&&<InFrontDialog open={creating} onClose={()=>setCreating(false)} title={formTitle} icon={screen==="M35-S06"?RotateCcw:Plus} lang={lang} busy={busy}>
   {creating&&<FormError message={notice}/>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={formTitle} columns={2}>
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
   <FormActions busy={busy} busyLabel={t.busy} icon={screen==="M35-S06"?<RotateCcw aria-hidden="true"/>:<Plus aria-hidden="true"/>} primary={formTitle}/>
  </form></InFrontDialog>}
  {state==="ready"&&<>{!creating&&<FormError message={notice}/>}{saved&&<p className={styles.status} role="status" aria-live="polite">{saved}</p>}</>}
  {state==="ready"&&screen==="M35-S01"&&<ModuleSettingsPanel base={SETTINGS} lang={lang}/>}
  {screen==="M35-S04"&&<RegistryPanel lang={lang}/>}
  {dialog}
 </section>;
}
