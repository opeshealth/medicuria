"use client";
/**
 * Reception desk settings (registers/facility-settings.d/reception.json: the m01.reception.* keys and, since V1151,
 * the unsaved-changes warning and the date/number display locales m01.facility.displayLocaleFr/En).
 * The generic register form cannot write them: the registry takes all six values together with the version the
 * administrator saw (POST /api/v1/clinical/patients/reception-settings), so this is one small form on the
 * Identity section. The server decides who may change them (patient:identity-settings); a refusal is shown in words.
 */
import {Save} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FormEvent} from "react";
import {uuidV4} from "../../lib/uuid";
import {Field,FormActions,FormError,FormSection,Panel,StateMessage} from "../dashboards/kit";
import {getJson,postJson} from "../dashboards/office/reception-kit";
import type {Locale} from "./text";

const URL_="/api/registry/proxy/reception-settings";
type Values={pointBlocks:string;pointFloors:string;pointDepartments:string;defaultRegistrationLanguage:string;stockRequestsScreen:string;frenchWording:string;
 unsavedChangesWarning:string;displayLocaleFr:string;displayLocaleEn:string;reasonCode:string};
/** Reason codes offered for a change (the server accepts any upper-case code; these are the plain ones). */
const REASONS=["HOSPITAL_LAYOUT_CHANGE","CORRECTION","POLICY_CHANGE"] as const;
const W={
 en:{title:"Reception desk",sub:"Check-in point lists, the registration form's first language, the Stock requests menu item and the French wording of the reception screens.",
  blocks:"Buildings or blocks",floors:"Floors",departments:"Departments",listHint:"One per line: code|English|French",lang:"First language of the registration form",
  stock:"Stock requests in the reception menu",stockOn:"Show the stock request page",stockOff:"Hide the menu item",wording:"French wording",corrected:"Corrected French",drawing:"The reception drawing's French",
  reason:"Reason for the change",reasons:{HOSPITAL_LAYOUT_CHANGE:"The hospital layout changed",CORRECTION:"Correcting a mistake",POLICY_CHANGE:"Hospital policy changed"},
  save:"Save reception settings",saved:"Saved. Reception uses the new settings now.",denied:"You are not allowed to change these settings. An administrator must do it.",
  stale:"Someone else changed these settings. The latest values are shown; check them and save again.",failed:"The settings were not saved. Check the lists and try again.",
  loadFailed:"The reception settings could not be read.",loading:"Reading the reception settings",choose:"Choose",
  unsaved:"Warn before leaving a form with unsaved changes",on:"On",off:"Off",localeFr:"Date and number format, French screens",localeEn:"Date and number format, English screens",
  localeHint:"Language and country code, for example fr-CM or en-CM"},
 fr:{title:"Accueil",sub:"Listes des points d’enregistrement, première langue du formulaire d’inscription, menu Demandes de stock et français des écrans d’accueil.",
  blocks:"Bâtiments ou blocs",floors:"Étages",departments:"Services",listHint:"Un par ligne : code|anglais|français",lang:"Première langue du formulaire d’inscription",
  stock:"Demandes de stock dans le menu de l’accueil",stockOn:"Afficher la page des demandes de stock",stockOff:"Masquer l’élément du menu",wording:"Français utilisé",corrected:"Français corrigé",drawing:"Français du dessin de l’accueil",
  reason:"Motif du changement",reasons:{HOSPITAL_LAYOUT_CHANGE:"La disposition de l’hôpital a changé",CORRECTION:"Correction d’une erreur",POLICY_CHANGE:"La politique de l’hôpital a changé"},
  save:"Enregistrer les réglages de l’accueil",saved:"Enregistré. L’accueil utilise maintenant les nouveaux réglages.",denied:"Vous n’êtes pas autorisé à modifier ces réglages. Un administrateur doit le faire.",
  stale:"Quelqu’un d’autre a modifié ces réglages. Les dernières valeurs sont affichées ; vérifiez-les et enregistrez à nouveau.",failed:"Les réglages n’ont pas été enregistrés. Vérifiez les listes et réessayez.",
  loadFailed:"Les réglages de l’accueil n’ont pas pu être lus.",loading:"Lecture des réglages de l’accueil",choose:"Choisir",
  unsaved:"Avertir avant de quitter un formulaire non enregistré",on:"Activé",off:"Désactivé",localeFr:"Format des dates et des nombres, écrans en français",localeEn:"Format des dates et des nombres, écrans en anglais",
  localeHint:"Code de langue et de pays, par exemple fr-CM ou en-CM"},
} as const;
/** [{code,en,fr}] as served, back to the "code|en|fr" lines the registry stores. */
const lines=(v:unknown)=>Array.isArray(v)?v.map(x=>typeof x==="string"?x:[(x as {code?:string}).code,(x as {en?:string}).en,(x as {fr?:string}).fr].join("|")).join("\n"):"";

export function ReceptionSettingsForm({locale}:{locale:Locale}){
 const t=W[locale];
 const [version,setVersion]=useState<number|null>(null);
 const [v,setV]=useState<Values|null>(null);
 const [problem,setProblem]=useState(false);
 const [busy,setBusy]=useState(false);
 const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const command=useRef({content:"",id:""});   // one commandId per intent, kept while the same content is retried
 const load=useCallback(async()=>{
  const r=await getJson<{version:number;settings:{key:string;value:unknown}[]}>(URL_);
  if(!r.ok||!Array.isArray(r.data.settings)){setProblem(true);return;}
  const val=(k:string)=>r.data.settings.find(s=>s.key==="m01.reception."+k)?.value;
  setProblem(false);setVersion(r.data.version);
  setV({pointBlocks:lines(val("pointBlocks")),pointFloors:lines(val("pointFloors")),pointDepartments:lines(val("pointDepartments")),
   defaultRegistrationLanguage:String(val("defaultRegistrationLanguage")??"fr"),stockRequestsScreen:String(val("stockRequestsScreen")??"STOCK_REQUESTS"),
   frenchWording:String(val("frenchWording")??"CORRECTED"),
   // V1151: shown with their registered defaults when an older registry does not return them yet.
   unsavedChangesWarning:String(val("unsavedChangesWarning")??"OFF"),
   displayLocaleFr:String(r.data.settings.find(s=>s.key==="m01.facility.displayLocaleFr")?.value??"fr-CM"),
   displayLocaleEn:String(r.data.settings.find(s=>s.key==="m01.facility.displayLocaleEn")?.value??"en-CM"),reasonCode:""});
 },[]);
 useEffect(()=>{void load();},[load]);
 if(problem)return <Panel title={t.title} description={t.sub}><StateMessage kind="error" message={t.loadFailed} lang={locale} onRetry={()=>void load()}/></Panel>;
 if(!v||version===null)return <Panel title={t.title} description={t.sub}><StateMessage kind="loading" message={t.loading} lang={locale}/></Panel>;
 const set=(k:keyof Values,x:string)=>setV(o=>o&&{...o,[k]:x});
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy||!v.reasonCode)return;
  const body={expectedVersion:version,...v};
  const content=JSON.stringify(body);
  if(command.current.content!==content)command.current={content,id:uuidV4()};
  setBusy(true);setMsg(null);
  const r=await postJson(URL_,{commandId:command.current.id,...body},command.current.id);
  setBusy(false);
  if(r.ok){command.current={content:"",id:""};setMsg({ok:true,text:t.saved});await load();return;}
  if(r.status===409||r.error==="stale_revision"){setMsg({ok:false,text:t.stale});await load();return;}
  setMsg({ok:false,text:r.status===401||r.status===403?t.denied:t.failed});
 };
 const list=(k:"pointBlocks"|"pointFloors"|"pointDepartments",label:string)=>
  <Field lang={locale} label={label} hint={t.listHint} required wide><textarea id={"reception-setting-"+k} rows={5} maxLength={4000} value={v[k]} onChange={e=>set(k,e.target.value)}/></Field>;
 return <Panel title={t.title} description={t.sub}>
  <form className="form-stack" noValidate onSubmit={e=>void submit(e)} data-reception-settings-form>
   <FormSection legend={t.title} columns={2}>
    {list("pointBlocks",t.blocks)}{list("pointFloors",t.floors)}{list("pointDepartments",t.departments)}
    <Field lang={locale} label={t.lang} required><select value={v.defaultRegistrationLanguage} onChange={e=>set("defaultRegistrationLanguage",e.target.value)}><option value="fr">Français</option><option value="en">English</option></select></Field>
    <Field lang={locale} label={t.stock} required><select value={v.stockRequestsScreen} onChange={e=>set("stockRequestsScreen",e.target.value)}><option value="STOCK_REQUESTS">{t.stockOn}</option><option value="HIDDEN">{t.stockOff}</option></select></Field>
    <Field lang={locale} label={t.wording} required><select value={v.frenchWording} onChange={e=>set("frenchWording",e.target.value)}><option value="CORRECTED">{t.corrected}</option><option value="DRAWING">{t.drawing}</option></select></Field>
    <Field lang={locale} label={t.unsaved} required><select value={v.unsavedChangesWarning} onChange={e=>set("unsavedChangesWarning",e.target.value)}><option value="OFF">{t.off}</option><option value="ON">{t.on}</option></select></Field>
    <Field lang={locale} label={t.localeFr} hint={t.localeHint} required><input type="text" maxLength={5} autoComplete="off" pattern="fr-[A-Z]{2}" value={v.displayLocaleFr} onChange={e=>set("displayLocaleFr",e.target.value.trim())}/></Field>
    <Field lang={locale} label={t.localeEn} hint={t.localeHint} required><input type="text" maxLength={5} autoComplete="off" pattern="en-[A-Z]{2}" value={v.displayLocaleEn} onChange={e=>set("displayLocaleEn",e.target.value.trim())}/></Field>
    <Field lang={locale} label={t.reason} required><select value={v.reasonCode} onChange={e=>set("reasonCode",e.target.value)}><option value="">{t.choose}</option>{REASONS.map(x=><option key={x} value={x}>{t.reasons[x]}</option>)}</select></Field>
   </FormSection>
   <FormError message={msg&&!msg.ok?msg.text:null}/>
   <p role="status" aria-live="polite">{msg?.ok?msg.text:""}</p>
   <FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={busy} disabled={!v.reasonCode}/>
  </form>
 </Panel>;
}
