"use client";
import {mayBeSaved} from "../../lib/answer-lost";
import {answerLostText} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {Plus,RefreshCw,Save,Settings,Trash2,UsersRound} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {checkedPayers,checkedValue,codeRule,parseAmounts,parseCodes,parseWholeNumbers,payerProblem,readSettings,saveSetting,showCodes,showPayers,showWholeNumbers,
 type Code,type PayerCategory,type Setting,type SettingsView,type Value} from "../../lib/settings/client";
import {nameAndWords,numberControl,offMeans} from "../../lib/facility-configuration/setting-view";
import {Badge,ConfirmDialog,Field,FormActions,FormError,FormSection,InFrontDisclosure,StateMessage,useInFrontConfirm} from "../dashboards/kit";
import styles from "./settings.module.css";
/** Plain EN/FR words for CHOICE option codes; an unknown code is shown as itself. M19 consultation_fee_charge_point: TRIAGE | RECEPTION. */
const CHOICE_WORDS:Record<string,{en:string;fr:string}>={TRIAGE:{en:"At triage",fr:"Au triage"},RECEPTION:{en:"At reception",fr:"À l’accueil"},
 // M19 expense_cashier_can_list and stock_requests_menu.
 ALL:{en:"All",fr:"Toutes"},OWN:{en:"Only their own",fr:"Seulement les siennes"},NONE:{en:"None",fr:"Aucune"},HIDDEN:{en:"Hidden",fr:"Masqué"},SHOWN:{en:"Shown",fr:"Affiché"},
 // M22 short_dated_acceptance.
 OTHER_PERSON_NAMED:{en:"The receiver names another person who accepted it",fr:"La personne qui réceptionne nomme une autre personne qui l’a acceptée"},
 OTHER_PERSON_CONFIRMS:{en:"The named person confirms in their own account before the stock is used",fr:"La personne nommée confirme dans son propre compte avant l’usage du stock"},
 RECEIVER_ALONE:{en:"The receiver accepts it alone, with a reason",fr:"La personne qui réceptionne l’accepte seule, avec un motif"},
 // M28 stat_census_method and M29 emergency_status_audience.
 EXACT_TIME:{en:"Each stay to the minute",fr:"Chaque séjour à la minute"},MIDNIGHT:{en:"Patients present at midnight",fr:"Patients présents à minuit"},
 ALL_STAFF:{en:"All staff",fr:"Tout le personnel"},ED:{en:"Emergency department",fr:"Service des urgences"},WRD:{en:"Wards",fr:"Services d’hospitalisation"},
 THR:{en:"Operating theatre",fr:"Bloc opératoire"},EMERGENCY_TEAM:{en:"Emergency team",fr:"Équipe d’urgence"},
 // M24: who decides, and the payslip language.
 DIRECTOR:{en:"Hospital director",fr:"Directeur de l’hôpital"},MEDICAL_DIRECTOR:{en:"Medical director",fr:"Directeur médical"},HR:{en:"Human resources",fr:"Ressources humaines"},
 REVIEWER:{en:"Roster reviewer in human resources",fr:"Vérificateur des plannings aux ressources humaines"},EITHER:{en:"Either of them",fr:"L’un ou l’autre"},
 EN:{en:"English",fr:"Anglais"},FR:{en:"French",fr:"Français"},BOTH:{en:"English and French",fr:"Anglais et français"}};
const choiceWord=(code:string,lang:Lang)=>CHOICE_WORDS[code]?.[lang]??code;
/** The options of a setting that has a fixed list. A service may also send the list as the rule of a required text (HR|EITHER): nobody should have to type such a code. */
export function choicesOf(s:Setting):string[]{
 if(s.type==="CHOICE")return s.options??[];
 const rule=(s.pattern??"").replace(/^\^|\$$/g,"");
 return s.type==="TEXT"&&s.min>0&&/^[A-Z][A-Z_]*(\|[A-Z][A-Z_]*)+$/.test(rule)?rule.split("|"):[];
}

type Lang="en"|"fr";
const TEXT={
 en:{yes:"Yes",no:"No",withoutCheck:"Warning: with this, work goes on without a check that protects patients.",safetyOff:"Warning: this switches off an automatic safety check that protects patients.",title:"Hospital settings",intro:"Each change is recorded with your name and reason. Most settings apply to this hospital at once; a setting marked “Needs a second person” applies only after a second, independent person approves it.",governed:"Needs a second person",proposed:"Proposed. It applies after a second, independent person approves it.",confirmGoverned:"{name}: {from} → {to}. This is a proposal: it applies to this hospital only after a second, independent person approves it. It is recorded with your name and reason.",loading:"Loading settings",
  retry:"Try again",unavailable:"Settings are not available now.",denied:"Your role cannot view these settings.",readOnly:"Your role can view these settings, not change them.",
  shipped:"Default",range:"Allowed",list:"Codes use capital letters, digits and underscores. Both names are required.",locked:"These codes must stay",code:"Code",en:"Name in English",fr:"Name in French",add:"Add entry",remove:"Remove",entry:"Entry",
  badCode:"Use capital letters, digits or underscores, starting with a letter, with no duplicate.",badName:"Enter a name without the | sign.",badNumber:"Enter a whole number in the allowed range.",badReason:"Give a reason of at least 5 characters.",reason:"Reason for the change (5 to 300 characters)",
  save:"Save",saved:"Saved.",changed:"Changed, not saved",confirm:"Save this change?",confirmBody:"{name}: {from} → {to}. It applies to this hospital at once and is recorded with your name and reason.",cancel:"Cancel",invalid:"Check the value and the reason.",stale:"Another person changed this setting. The latest value is shown; check it and save again.",
  order:"The warning, first or lowest value must stay below the critical, longest or highest value.",failed:"Not saved. You can try again.",
  ownCodes:"Codes as the hospital writes them: letters, digits, dots, underscores or hyphens. Both names are required.",badOwnCode:"Use the allowed characters only, with no duplicate.",
  badText:"Use at most {max} characters, in the form shown.",textRule:"At most {max} characters. Leave empty if not used.",textRequired:"Required: {min} to {max} characters, in the form shown.",badChoice:"Choose one of the options.",choose:"Choose",empty:"Not set",
  numbersRule:"1 to {n} whole numbers from {min} to {max}, each larger than the one before, separated by commas.",
  amountsRule:"1 to {n} different amounts in the smallest currency unit (for example cents), from {min} to {max}, separated by commas. Not set until the hospital enters its own.",badAmounts:"Enter 1 to {n} different whole amounts in the allowed range, separated by commas.",badNumbers:"Enter 1 to {n} whole numbers in the allowed range, each larger than the one before.",
  payersRule:"One entry per third-party payer: the payer reference and the hospital's category code (capital letters, digits and underscores). Not allowed as a category: {reserved}. With no entry, every payer is shown as not mapped.",
  payer:"Payer reference",category:"Category code",badPayer:"Enter the payer reference once, without the | sign (at most 120 characters).",badCategory:"Use capital letters, digits or underscores, starting with a letter, not a reserved name."},
 fr:{yes:"Oui",no:"Non",withoutCheck:"Attention : avec ce choix, le travail continue sans un contrôle qui protège les patients.",safetyOff:"Attention : ceci désactive un contrôle de sécurité automatique qui protège les patients.",title:"Paramètres de l'hôpital",intro:"Chaque modification est enregistrée avec votre nom et le motif. La plupart des paramètres s'appliquent aussitôt à cet hôpital ; un paramètre marqué « Nécessite une seconde personne » ne s'applique qu'après l'approbation d'une seconde personne, indépendante.",governed:"Nécessite une seconde personne",proposed:"Proposé. Il s'applique après l'approbation d'une seconde personne, indépendante.",confirmGoverned:"{name} : {from} → {to}. Il s'agit d'une proposition : elle ne s'applique à cet hôpital qu'après l'approbation d'une seconde personne, indépendante. Elle est enregistrée avec votre nom et le motif.",loading:"Chargement des paramètres",
  retry:"Réessayer",unavailable:"Les paramètres ne sont pas disponibles.",denied:"Votre rôle ne permet pas de voir ces paramètres.",readOnly:"Votre rôle permet de voir ces paramètres, pas de les modifier.",
  shipped:"Valeur par défaut",range:"Autorisé",list:"Les codes utilisent des majuscules, des chiffres et le tiret bas. Les deux noms sont obligatoires.",locked:"Ces codes doivent rester",code:"Code",en:"Nom en anglais",fr:"Nom en français",add:"Ajouter une entrée",remove:"Retirer",entry:"Entrée",
  badCode:"Utilisez des majuscules, des chiffres ou le tiret bas, en commençant par une lettre, sans doublon.",badName:"Saisissez un nom sans le signe |.",badNumber:"Saisissez un nombre entier dans la plage autorisée.",badReason:"Indiquez un motif d’au moins 5 caractères.",reason:"Motif de la modification (5 à 300 caractères)",
  save:"Enregistrer",saved:"Enregistré.",changed:"Modifié, non enregistré",confirm:"Enregistrer cette modification ?",confirmBody:"{name} : {from} → {to}. Elle s'applique aussitôt à cet hôpital et est enregistrée avec votre nom et le motif.",cancel:"Annuler",invalid:"Vérifiez la valeur et le motif.",stale:"Une autre personne a modifié ce paramètre. La dernière valeur est affichée ; vérifiez-la puis enregistrez.",
  order:"La valeur d'alerte, la première ou la plus basse doit rester sous la valeur critique, maximale ou la plus haute.",failed:"Non enregistré. Vous pouvez réessayer.",
  ownCodes:"Codes tels que l'hôpital les écrit : lettres, chiffres, points, tirets bas ou tirets. Les deux noms sont obligatoires.",badOwnCode:"Utilisez uniquement les caractères autorisés, sans doublon.",
  badText:"Utilisez au plus {max} caractères, dans la forme indiquée.",textRule:"Au plus {max} caractères. Laissez vide si non utilisé.",textRequired:"Obligatoire : {min} à {max} caractères, dans la forme indiquée.",badChoice:"Choisissez une des options.",choose:"Choisir",empty:"Non défini",
  numbersRule:"De 1 à {n} nombres entiers de {min} à {max}, chacun plus grand que le précédent, séparés par des virgules.",
  amountsRule:"De 1 à {n} montants différents dans la plus petite unité monétaire (par exemple les centimes), de {min} à {max}, séparés par des virgules. Non défini tant que l'hôpital n'a pas saisi les siens.",badAmounts:"Saisissez de 1 à {n} montants entiers différents dans la plage autorisée, séparés par des virgules.",badNumbers:"Saisissez de 1 à {n} nombres entiers dans la plage autorisée, chacun plus grand que le précédent.",
  payersRule:"Une entrée par tiers payant : la référence du payeur et le code de catégorie de l'hôpital (majuscules, chiffres et tiret bas). Interdits comme catégorie : {reserved}. Sans entrée, chaque payeur est affiché comme non classé.",
  payer:"Référence du payeur",category:"Code de catégorie",badPayer:"Saisissez la référence du payeur une seule fois, sans le signe | (au plus 120 caractères).",badCategory:"Utilisez des majuscules, des chiffres ou le tiret bas, en commençant par une lettre, sans nom réservé."}
} as const;

/** Settings of one module inside its own screen. The service decides who may read or change them. */
export function ModuleSettingsPanel({base,lang}:{base:string;lang:Lang}){
 const t=TEXT[lang];
 const [view,setView]=useState<SettingsView|null>(null);
 const [problem,setProblem]=useState<"denied"|"unavailable"|null>(null);
 const [open,setOpen]=useState(false);const [notes,setNotes]=useState<Record<string,string>>({});
 const load=useCallback(async()=>{
  setProblem(null);
  const r=await readSettings(base);
  if(r.ok)setView(r.view);else setProblem(r.status===401||r.status===403?"denied":"unavailable");
 },[base]);
 useEffect(()=>{if(open)void load();},[open,load]);
 return <InFrontDisclosure label={t.title} icon={Settings} title={t.title} description={t.intro} size="wide" lang={lang} initialFocus="close" onOpenChange={setOpen}>
  {problem==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
  {problem==="unavailable"&&<StateMessage kind="error" message={t.unavailable} action={<button type="button" className="button-secondary" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
  {!problem&&!view&&<StateMessage kind="loading" message={t.loading+"…"}/>}
  {!problem&&view&&<>
   {!view.canEdit&&<p className={styles.hint}>{t.readOnly}</p>}
   {view.settings.map(s=><SettingRow key={s.key+"@"+s.version} base={base} lang={lang} setting={s} canEdit={view.canEdit} onView={setView} reload={load}
    notice={notes[s.key]??""} setNotice={n=>setNotes(o=>({...o,[s.key]:n}))}/>)}
  </>}
 </InFrontDisclosure>;
}
/** Why a module setting was not saved, in words. */
export const refusedWords=(r:{status:number;code:string},lang:Lang):string=>{const t=TEXT[lang];return r.code==="stale_version"?t.stale:r.code==="setting_order_invalid"?t.order:r.code==="picked_jobs_without_holder"?(lang==="fr"?"Personne n’occupe l’un des postes choisis. Choisissez un poste occupé. Rien n’a été enregistré.":"Nobody holds any of the jobs you picked. Pick a job that somebody holds. Nothing was saved."):r.code==="job_holders_unavailable"?(lang==="fr"?"Il n’a pas été possible de lire qui occupe les postes choisis. Rien n’a été enregistré. Réessayez dans un moment.":"It could not be read who holds the jobs you picked. Nothing was saved. Try again in a moment."):r.code==="second_person_required"?(lang==="fr"?"Vous l’avez déjà demandé. Une autre personne doit enregistrer la même modification.":"You already asked for this. Another person must save the same change."):r.code==="invalid_setting_value"?t.invalid:r.status===403?t.readOnly:mayBeSaved(r)?answerLostText(lang):t.failed;};
/** The words of a number that only means yes or no, or whose numbers have names; empty when it is an ordinary number. */
export function numberAnswers(s:{type?:string;min?:number;max?:number;labelEn?:string;labelFr?:string},lang:Lang):{value:string;label:string}[]{
 if(s.type!=="INTEGER")return [];
 const {words}=nameAndWords((lang==="fr"?s.labelFr:s.labelEn)??""),control=numberControl(s.min,s.max,words),off=offMeans(words);
 return control.kind==="switch"?[{value:"1",label:TEXT[lang].yes},{value:"0",label:TEXT[lang].no+(off?": "+off:"")}]:control.kind==="select"?control.options:[];
}
/** One line for a value of a module setting. */
export function shown(value:Value,lang:Lang,choice=false){
 if(value===null||value===undefined)return TEXT[lang].empty;
 if(typeof value==="number")return String(value);
 if(typeof value==="string")return (choice?choiceWord(value,lang):value)||TEXT[lang].empty;
 if(!value.length)return TEXT[lang].empty;
 const first=value[0];
 if(typeof first==="number")return showWholeNumbers(value as number[]);
 return "payer" in first?showPayers(value as PayerCategory[]):(value as Code[]).map(x=>x[lang]).join(", ");
}
/** The editor of one setting. The hospital settings page opens it for a single setting; `safety` marks an automatic safety check (1 = on, 0 = off). */
export function SettingRow({base,lang,setting:s,canEdit,onView,reload,notice,setNotice,safety=false,safetyWhenOn=false}:{safety?:boolean;/** Switching it on takes a check away. */safetyWhenOn?:boolean;base:string;lang:Lang;setting:Setting;canEdit:boolean;onView:(v:SettingsView)=>void;reload:()=>Promise<void>;notice:string;setNotice:(n:string)=>void}){
 const t=TEXT[lang];
 const list=s.type==="CODES",payers=s.type==="PAYER_CATEGORIES",amounts=s.type==="AMOUNTS",numbers=s.type==="WHOLE_NUMBERS"||amounts;
 // A hospital's own list (its ward codes, for example) is written as the hospital writes it; a list of capital-letter codes is typed in capitals.
 const rule=codeRule(s),own=Boolean(s.pattern)&&s.pattern!.replace(/^\^|\$$/g,"")!=="[A-Z][A-Z0-9_]+",fewest=s.minEntries??1;
 const [number,setNumber]=useState(list||payers?"":numbers?showWholeNumbers(s.value as number[]|null):String(s.value??""));
 const [entries,setEntries]=useState<Code[]>(list?s.value as Code[]:[]);
 const [pairs,setPairs]=useState<PayerCategory[]>(payers?s.value as PayerCategory[]:[]);
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);const [tried,setTried]=useState(false);const [asking,setAsking]=useState(false);
 const attempt=useRef<{content:string;id:string}|null>(null);
 // A number that only means yes or no, or whose numbers have names (1 = Monday), is chosen by its words; the service still receives the number.
 const answers=numberAnswers(s,lang),label=answers.length?nameAndWords(lang==="fr"?s.labelFr:s.labelEn).name:lang==="fr"?s.labelFr:s.labelEn;
 // A single named number (0 = midnight) stays in the hint: the box is still a number.
 const say=(v:Value)=>answers.find(o=>o.value===String(v))?.label??shown(v,lang,choice);
 const choices=choicesOf(s),choice=s.type==="CHOICE"||choices.length>0;
 // A governed setting (two-person rule) carries its open proposal, or null: saving only proposes the change.
 const governed="proposal" in s;
 const reserved=s.reserved??[],most=s.maxEntries??6;
 const dirty=list?showCodes(entries)!==showCodes(s.value as Code[]):payers?JSON.stringify(pairs)!==JSON.stringify(s.value):
  numbers?number!==showWholeNumbers(s.value as number[]|null):number!==String(s.value??"");
 const value:Value|null=list?parseCodes(showCodes(entries),rule,fewest===0):payers?checkedPayers(s,pairs):amounts?parseAmounts(s,number):numbers?parseWholeNumbers(s,number):checkedValue(s,number);
 const codeError=(x:Code,i:number)=>!rule.test(x.code)||x.code.length<s.min||x.code.length>s.max||entries.findIndex(y=>y.code===x.code)!==i?(own?t.badOwnCode:t.badCode):null;
 const nameError=(name:string)=>!name.trim()||name.includes("|")||name.trim().length>80?t.badName:null;
 const valueOk=value!==null&&(!list||
  entries.every((x,i)=>!codeError(x,i)&&!nameError(x.en)&&!nameError(x.fr))&&s.locked.every(c=>(value as Code[]).some(x=>x.code===c)));
 const reasonOk=reason.trim().length>=5;
 const change=(i:number,part:Partial<Code>)=>setEntries(old=>old.map((x,n)=>n===i?{...x,...part}:x));
 const changePair=(i:number,part:Partial<PayerCategory>)=>setPairs(old=>old.map((x,n)=>n===i?{...x,...part}:x));
 // Inside the in-front settings dialog the question is asked in that dialog's own bar, so no second modal stacks on it.
 const inFrontConfirm=useInFrontConfirm();
 const question=()=>(safety&&typeof value==="number"&&value<Number(s.value)?t.safetyOff+" ":safetyWhenOn&&typeof value==="number"&&value>Number(s.value)?t.withoutCheck+" ":"")+(governed?t.confirmGoverned:t.confirmBody).replace("{name}",label).replace("{from}",say(s.value)).replace("{to}",list?shown(entries,lang):payers?shown(pairs,lang):value===null||(Array.isArray(value)&&!numbers)?number:say(value));
 const ask=()=>{
  setTried(true);
  if(value===null||!valueOk||!reasonOk){setNotice(t.invalid);return;}
  setNotice("");
  if(inFrontConfirm)void inFrontConfirm({title:t.confirm,message:question(),confirmLabel:t.save,cancelLabel:t.cancel}).then(ok=>{if(ok)void save();});
  else setAsking(true);
 };
 const save=async()=>{
  setAsking(false);
  if(value===null||!valueOk||!reasonOk)return;
  const content=JSON.stringify([value,s.version,reason.trim()]);
  if(attempt.current?.content!==content)attempt.current={content,id:uuidV4()};
  setBusy(true);setNotice("");
  const r=await saveSetting(base,s.key,value,s.version,reason.trim(),attempt.current.id);
  setBusy(false);
  if(r.ok){setNotice(governed&&String(r.view.settings.find(x=>x.key===s.key)?.value)!==String(value)?t.proposed:t.saved);onView(r.view);return;}
  if(r.code==="stale_version"){setNotice(t.stale);await reload();return;}
  setNotice(refusedWords(r,lang));
 };
 const off=!canEdit||busy;
 const textRule=(s.min>0?t.textRequired.replace("{min}",String(s.min)):t.textRule).replace("{max}",String(s.max));
 const numbersRule=(amounts?t.amountsRule:t.numbersRule).replace("{n}",String(most)).replace("{min}",String(s.min)).replace("{max}",String(s.max));
 const rules=list?(own?t.ownCodes:t.list)+(s.locked.length?" "+t.locked+": "+s.locked.join(", ")+".":""):choice?t.range+": "+choices.map(o=>choiceWord(o,lang)).join(", ")+".":s.type==="TEXT"?textRule:
  numbers?numbersRule:payers?t.payersRule.replace("{reserved}",reserved.join(", ")):t.range+": "+s.min+" – "+s.max+".";
 const standard=t.shipped+": "+say(s.default)+"."+(answers.length?"":" "+rules);
 const saved=notice===t.saved||notice===t.proposed||notice===t.stale;
 return <form className={"form-stack "+styles.row} noValidate onSubmit={e=>{e.preventDefault();ask();}}>
  <FormSection legend={label} note={standard}>
   {governed&&<Badge tone="info" icon={UsersRound}>{t.governed}</Badge>}
   {(s.proposal as {sendAgain?:boolean}|null|undefined)?.sendAgain===true&&<p className={styles.hint}>{lang==="fr"?"Une personne a demandé de désactiver ce contrôle. Il reste actif jusqu’à ce qu’une autre personne enregistre la même modification.":"Somebody asked to switch this check off. It stays on until another person saves the same change."}</p>}
   {answers.length>0&&<Field label={label} lang={lang} required error={tried&&!valueOk?t.badChoice:null}>
    <select value={number} disabled={off} onChange={e=>setNumber(e.target.value)}>{!answers.some(o=>o.value===number)&&<option value="">{t.choose}</option>}{answers.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>}
   {s.type==="INTEGER"&&!answers.length&&<Field label={label} lang={lang} required hint={t.range+": "+s.min+" – "+s.max} error={tried&&!valueOk?t.badNumber:null}>
    <input type="text" inputMode="numeric" autoComplete="off" value={number} disabled={off} onChange={e=>setNumber(e.target.value)}/></Field>}
   {numbers&&<Field label={label} lang={lang} required hint={numbersRule} error={tried&&!valueOk?(amounts?t.badAmounts:t.badNumbers).replace("{n}",String(most)):null}>
    <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} value={number} disabled={off} onChange={e=>setNumber(e.target.value)}/></Field>}
   {payers&&pairs.map((x,i)=>{const p=tried?payerProblem(pairs,i,reserved):null;return <div key={i} className={styles.entry} role="group" aria-label={t.entry+" "+(i+1)}>
    <Field label={t.payer} lang={lang} required error={p==="payer"?t.badPayer:null}><input value={x.payer} maxLength={120} disabled={off} autoComplete="off" spellCheck={false} onChange={e=>changePair(i,{payer:e.target.value})}/></Field>
    <Field label={t.category} lang={lang} required error={p==="category"?t.badCategory:null}><input value={x.category} maxLength={40} disabled={off} autoComplete="off" spellCheck={false} onChange={e=>changePair(i,{category:e.target.value.toUpperCase()})}/></Field>
    {canEdit&&<button type="button" className={"button-secondary "+styles.remove} disabled={busy} aria-label={t.remove+": "+(x.payer||t.entry+" "+(i+1))} onClick={()=>setPairs(old=>old.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t.remove}</button>}
   </div>;})}
   {payers&&canEdit&&pairs.length<s.max&&<button type="button" className={"button-secondary "+styles.add} disabled={busy} onClick={()=>setPairs(old=>[...old,{payer:"",category:""}])}><Plus aria-hidden="true"/>{t.add}</button>}
   {s.type==="TEXT"&&!choice&&<Field label={label} lang={lang} hint={textRule} error={tried&&!valueOk?t.badText.replace("{max}",String(s.max)):null}>
    <input type="text" autoComplete="off" spellCheck={false} maxLength={s.max} value={number} disabled={off} onChange={e=>setNumber(e.target.value)}/></Field>}
   {choice&&<Field label={label} lang={lang} required error={tried&&!valueOk?t.badChoice:null}>
    <select value={number} disabled={off} onChange={e=>setNumber(e.target.value)}>{!choices.includes(number)&&<option value="">{t.choose}</option>}{choices.map(o=><option key={o} value={o}>{choiceWord(o,lang)}</option>)}</select></Field>}
   {list&&entries.map((x,i)=><div key={i} className={styles.entry} role="group" aria-label={t.entry+" "+(i+1)}>
    <Field label={t.code} lang={lang} required error={tried?codeError(x,i):null}>
     <input value={x.code} maxLength={s.max} disabled={off} readOnly={s.locked.includes(x.code)&&(s.value as Code[]).some(y=>y.code===x.code)} autoComplete="off" spellCheck={false} onChange={e=>change(i,{code:own?e.target.value:e.target.value.toUpperCase()})}/></Field>
    <Field label={t.en} lang={lang} required error={tried?nameError(x.en):null}><input value={x.en} maxLength={80} disabled={off} onChange={e=>change(i,{en:e.target.value})}/></Field>
    <Field label={t.fr} lang={lang} required error={tried?nameError(x.fr):null}><input value={x.fr} maxLength={80} disabled={off} onChange={e=>change(i,{fr:e.target.value})}/></Field>
    {canEdit&&!s.locked.includes(x.code)&&<button type="button" className={"button-secondary "+styles.remove} disabled={busy||entries.length<=Math.max(fewest,0)} aria-label={t.remove+": "+(x.code||t.entry+" "+(i+1))} onClick={()=>setEntries(old=>old.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t.remove}</button>}
   </div>)}
   {list&&canEdit&&entries.length<40&&<button type="button" className={"button-secondary "+styles.add} disabled={busy} onClick={()=>setEntries(old=>[...old,{code:"",en:"",fr:""}])}><Plus aria-hidden="true"/>{t.add}</button>}
   {canEdit&&dirty&&<Field label={t.reason} lang={lang} required wide error={tried&&!reasonOk?t.badReason:null}>
    <input value={reason} maxLength={300} disabled={busy} onChange={e=>setReason(e.target.value)}/></Field>}
  </FormSection>
  <FormError message={notice&&!saved?notice:null}/>
  {canEdit&&dirty&&<Badge tone="warning">{t.changed}</Badge>}
  {canEdit&&dirty&&<FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={busy}/>}
  <ConfirmDialog open={asking} lang={lang} tone="primary" title={t.confirm} confirmLabel={t.save} cancelLabel={t.cancel}
   message={question()}
   onConfirm={()=>void save()} onCancel={()=>setAsking(false)}/>
  <p className={styles.notice} role="status" aria-live="polite">{saved?notice:""}</p>
 </form>;
}
