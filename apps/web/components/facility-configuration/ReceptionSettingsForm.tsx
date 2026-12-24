"use client";
/**
 * Reception desk settings (registers/facility-settings.d/reception.json: the m01.reception.* keys and, since V1151,
 * the unsaved-changes warning and the date/number display locales m01.facility.displayLocaleFr/En).
 * Since V1156 also what each reception page shows beyond the drawing, the task defaults, the records office role, the appointment
 * preparation sentence, the day plan and where the server runs (SCREEN below holds their registered defaults).
 * The generic register form cannot write them: the registry takes all the values together with the version the
 * administrator saw (POST /api/v1/clinical/patients/reception-settings), so this is one small form on the
 * Identity section. The server decides who may change them (patient:identity-settings); a refusal is shown in words.
 */
import {Save} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FormEvent} from "react";
import {uuidV4} from "../../lib/uuid";
import {Field,FormActions,FormError,FormSection,Panel,StateMessage} from "../dashboards/kit";
import {getJson,postJson} from "../dashboards/office/reception-kit";
import {WardPicker} from "../shared-pickers/pickers";
import type {Locale} from "./text";

const URL_="/api/registry/proxy/reception-settings";
/** V1156 settings and their registered defaults (ReceptionSettings.ScreenOption), used until an older registry returns them. */
const SCREEN={noAnswerButton:"HIDDEN",panelVisitType:"HIDDEN",emergencyMark:"SHOWN",reviewQuestionRow:"HIDDEN",phonePointPicker:"HIDDEN",teamView:"DRAWN",
 consentRemindersOnTasks:"HIDDEN",defaultTaskWard:"",defaultTaskKind:"",recordsOfficeRole:"RECORDS_OFFICE",
 appointmentPreparationFr:"Venez 15 minutes avant avec une pièce d’identité et votre carte d’assurance.",
 appointmentPreparationEn:"Come 15 minutes early with an identity document and your insurance card.",
 dayPlan:"07:00|Open the desk and check-in points|Ouvrir le guichet et les points d’enregistrement\n07:05|Read the night handover|Lire la transmission de nuit\n08:00|Arrivals and registration|Arrivées et enregistrement\n12:30|Break|Pause\n14:45|Hand over to the afternoon shift|Transmettre à l’équipe de l’après-midi",
 workdayGateScan:"OFF",installationType:"ON_PREMISES",identityDocumentType:"REQUIRED",patientNumberPrefix:"SPH",patientNumberDigits:"7",patientSearchesPerMinute:"120"};
type ScreenKey=keyof typeof SCREEN;
const SCREEN_KEYS=Object.keys(SCREEN) as ScreenKey[];
/** The settings with two fixed values, in the order they are shown. */
const CHOICES=[["noAnswerButton",["HIDDEN","SHOWN"]],["panelVisitType",["HIDDEN","SHOWN"]],["emergencyMark",["SHOWN","HIDDEN"]],["reviewQuestionRow",["HIDDEN","SHOWN"]],
 ["phonePointPicker",["HIDDEN","SHOWN"]],["teamView",["DRAWN","EXTENDED"]],["consentRemindersOnTasks",["HIDDEN","SHOWN"]],["workdayGateScan",["OFF","ON"]],
 ["installationType",["ON_PREMISES","HOSTED"]],["identityDocumentType",["REQUIRED","OPTIONAL"]],["patientNumberDigits",["5","6","7","8","9","10"]]] as const;
type Values={pointBlocks:string;pointFloors:string;pointDepartments:string;defaultRegistrationLanguage:string;stockRequestsScreen:string;frenchWording:string;
 unsavedChangesWarning:string;displayLocaleFr:string;displayLocaleEn:string;reasonCode:string}&Record<ScreenKey,string>;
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
  localeHint:"Language and country code, for example fr-CM or en-CM",
  pages:"What the reception pages show",
  screen:{noAnswerButton:"No answer button on a called person",panelVisitType:"Visit type line in the arrival panel",emergencyMark:"Red Emergency mark on arrivals and the queue",
   reviewQuestionRow:"Pregnancy question row on Review of a check-in point",phonePointPicker:"Check-in point list above the patient phone",teamView:"Team and roster",
   consentRemindersOnTasks:"Consent reminders on Tasks",workdayGateScan:"Gate QR scan on My workday",installationType:"Where the hospital’s server runs",identityDocumentType:"Type of identity document at registration (“No document presented” is always a choice)",patientNumberDigits:"Digits of a patient number"},
  option:{SHOWN:"Show",HIDDEN:"Hide",DRAWN:"Today’s team only",EXTENDED:"Also another date and vacant shifts",ON:"On",OFF:"Off",ON_PREMISES:"In the hospital: Online (Local)",HOSTED:"Outside the hospital: Online",REQUIRED:"Must be chosen",OPTIONAL:"May be left empty","5":"5","6":"6","7":"7","8":"8","9":"9","10":"10"},
  numberPrefix:"Letters at the start of a patient number",numberHint:"1 to 6 capital letters or digits, for example SPH for SPH-0000123. A change applies to new patients only; a patient keeps the number already given.",
  searches:"Patient searches one person may make in a minute",searchesHint:"30 to 600, normally 120. It protects patient records against bulk reading, so it cannot be switched off. An emergency can always be registered.",
  taskWard:"Department of a task added at reception",taskKind:"Kind of a task added at reception",taskHint:"Code of an active nursing task kind. While the department or the kind is empty, the form asks for both.",
  role:"Message role of the records office",roleHint:"Capital letters, for example RECORDS_OFFICE. Leave empty to remove it from Messages. The role needs an active message route.",
  prepFr:"Before an appointment, French",prepEn:"Before an appointment, English",plan:"Steps of the day on My workday",planHint:"One per line: 07:00|English|French"},
 fr:{title:"Accueil",sub:"Listes des points d’enregistrement, première langue du formulaire d’inscription, menu Demandes de stock et français des écrans d’accueil.",
  blocks:"Bâtiments ou blocs",floors:"Étages",departments:"Services",listHint:"Un par ligne : code|anglais|français",lang:"Première langue du formulaire d’inscription",
  stock:"Demandes de stock dans le menu de l’accueil",stockOn:"Afficher la page des demandes de stock",stockOff:"Masquer l’élément du menu",wording:"Français utilisé",corrected:"Français corrigé",drawing:"Français du dessin de l’accueil",
  reason:"Motif du changement",reasons:{HOSPITAL_LAYOUT_CHANGE:"La disposition de l’hôpital a changé",CORRECTION:"Correction d’une erreur",POLICY_CHANGE:"La politique de l’hôpital a changé"},
  save:"Enregistrer les réglages de l’accueil",saved:"Enregistré. L’accueil utilise maintenant les nouveaux réglages.",denied:"Vous n’êtes pas autorisé à modifier ces réglages. Un administrateur doit le faire.",
  stale:"Quelqu’un d’autre a modifié ces réglages. Les dernières valeurs sont affichées ; vérifiez-les et enregistrez à nouveau.",failed:"Les réglages n’ont pas été enregistrés. Vérifiez les listes et réessayez.",
  loadFailed:"Les réglages de l’accueil n’ont pas pu être lus.",loading:"Lecture des réglages de l’accueil",choose:"Choisir",
  unsaved:"Avertir avant de quitter un formulaire non enregistré",on:"Activé",off:"Désactivé",localeFr:"Format des dates et des nombres, écrans en français",localeEn:"Format des dates et des nombres, écrans en anglais",
  localeHint:"Code de langue et de pays, par exemple fr-CM ou en-CM",
  pages:"Ce que montrent les pages de l’accueil",
  screen:{noAnswerButton:"Bouton Pas de réponse pour une personne appelée",panelVisitType:"Ligne Type de visite dans le détail de l’arrivée",emergencyMark:"Marque rouge Urgence sur les arrivées et la file",
   reviewQuestionRow:"Ligne de la question sur la grossesse à la vérification d’un point",phonePointPicker:"Liste des points au-dessus du téléphone du patient",teamView:"Équipe et planning",
   consentRemindersOnTasks:"Rappels de consentement dans les tâches",workdayGateScan:"Scan du QR code du poste de garde dans Ma journée",installationType:"Emplacement du serveur de l’hôpital",identityDocumentType:"Type de pièce d’identité à l’enregistrement (« Aucun document présenté » reste toujours possible)",patientNumberDigits:"Chiffres du numéro de patient"},
  option:{SHOWN:"Afficher",HIDDEN:"Masquer",DRAWN:"L’équipe du jour seulement",EXTENDED:"Aussi une autre date et les postes vacants",ON:"Activé",OFF:"Désactivé",ON_PREMISES:"Dans l’hôpital : en ligne (local)",HOSTED:"Hors de l’hôpital : en ligne",REQUIRED:"À choisir obligatoirement",OPTIONAL:"Peut rester vide","5":"5","6":"6","7":"7","8":"8","9":"9","10":"10"},
  numberPrefix:"Lettres au début du numéro de patient",numberHint:"1 à 6 majuscules ou chiffres, par exemple SPH pour SPH-0000123. Un changement ne vaut que pour les nouveaux patients ; un patient garde le numéro déjà donné.",
  searches:"Recherches de patients par personne et par minute",searchesHint:"De 30 à 600, normalement 120. Cette limite protège les dossiers contre une lecture en masse et ne peut pas être désactivée. Une urgence peut toujours être enregistrée.",
  taskWard:"Service d’une tâche ajoutée à l’accueil",taskKind:"Type d’une tâche ajoutée à l’accueil",taskHint:"Code d’un type de tâche infirmière actif. Tant que le service ou le type est vide, le formulaire demande les deux.",
  role:"Rôle de messagerie du bureau des dossiers",roleHint:"En majuscules, par exemple RECORDS_OFFICE. Laissez vide pour le retirer des messages. Le rôle a besoin d’un acheminement actif.",
  prepFr:"Avant un rendez-vous, en français",prepEn:"Avant un rendez-vous, en anglais",plan:"Étapes du jour dans Ma journée",planHint:"Une par ligne : 07:00|anglais|français"},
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
  // The day plan comes back as a list like the three point lists; the others are plain text.
  const screen=Object.fromEntries(SCREEN_KEYS.map(k=>{const x=r.data.settings.find(s=>s.key==="m01.reception."+k||s.key==="m01.facility."+k||s.key==="m01.registration."+k)?.value??SCREEN[k];
   return [k,Array.isArray(x)?lines(x):String(x)];})) as Record<ScreenKey,string>;
  setV({...screen,pointBlocks:lines(val("pointBlocks")),pointFloors:lines(val("pointFloors")),pointDepartments:lines(val("pointDepartments")),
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
 /** Saves the reception settings with the version read and a coded reason. When somebody else saved first, the settings are read again and nothing is
  * overwritten. */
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
    <Field lang={locale} label={t.numberPrefix} hint={t.numberHint} required><input type="text" maxLength={6} autoComplete="off" pattern="[A-Z0-9]{1,6}" value={v.patientNumberPrefix} onChange={e=>set("patientNumberPrefix",e.target.value.trim().toUpperCase())}/></Field>
    <Field lang={locale} label={t.searches} hint={t.searchesHint} required><input type="number" inputMode="numeric" min={30} max={600} step={1} value={v.patientSearchesPerMinute} onChange={e=>set("patientSearchesPerMinute",e.target.value.trim())}/></Field>
   </FormSection>
   <FormSection legend={t.pages} columns={2}>
    {CHOICES.map(([k,options])=><Field key={k} lang={locale} label={t.screen[k]} required><select id={"reception-setting-"+k} value={v[k]} onChange={e=>set(k,e.target.value)}>{options.map(o=><option key={o} value={o}>{t.option[o]}</option>)}</select></Field>)}
    <WardPicker id="reception-setting-defaultTaskWard" lang={locale} label={t.taskWard} value={v.defaultTaskWard} onChange={x=>set("defaultTaskWard",x)}/>
    <Field lang={locale} label={t.taskKind} hint={t.taskHint}><input type="text" maxLength={64} autoComplete="off" value={v.defaultTaskKind} onChange={e=>set("defaultTaskKind",e.target.value.trim())}/></Field>
    <Field lang={locale} label={t.role} hint={t.roleHint}><input type="text" maxLength={64} autoComplete="off" value={v.recordsOfficeRole} onChange={e=>set("recordsOfficeRole",e.target.value.trim())}/></Field>
    <Field lang={locale} label={t.prepFr} required wide><input type="text" lang="fr" maxLength={300} autoComplete="off" value={v.appointmentPreparationFr} onChange={e=>set("appointmentPreparationFr",e.target.value)}/></Field>
    <Field lang={locale} label={t.prepEn} required wide><input type="text" lang="en" maxLength={300} autoComplete="off" value={v.appointmentPreparationEn} onChange={e=>set("appointmentPreparationEn",e.target.value)}/></Field>
    <Field lang={locale} label={t.plan} hint={t.planHint} required wide><textarea id="reception-setting-dayPlan" rows={6} maxLength={4000} value={v.dayPlan} onChange={e=>set("dayPlan",e.target.value)}/></Field>
    <Field lang={locale} label={t.reason} required><select value={v.reasonCode} onChange={e=>set("reasonCode",e.target.value)}><option value="">{t.choose}</option>{REASONS.map(x=><option key={x} value={x}>{t.reasons[x]}</option>)}</select></Field>
   </FormSection>
   <FormError message={msg&&!msg.ok?msg.text:null}/>
   <p role="status" aria-live="polite">{msg?.ok?msg.text:""}</p>
   <FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={busy} disabled={!v.reasonCode}/>
  </form>
 </Panel>;
}
