"use client";
/** The reactions of an allergy, chosen by name from one list, or written in words. Each has an optional severity. A reaction recorded earlier from another
 * list stays as it was and is shown by its words. */
import {X} from "lucide-react";
import {Field} from "../dashboards/kit/Form";
import {stateLabel} from "../../lib/clinical/server-message";
import {OTHER_REACTION,REACTIONS,REACTION_SYSTEM,inWords,reactionName} from "../../lib/allergies/reactions";
import actions from "../shared-pickers/actions.module.css";
import {dict,type Lang} from "./allergy-i18n";
import css from "./allergy-pick.module.css";

export type DraftReaction={system:string;code:string;display:string;severity:string};
const SEVERITY=["mild","moderate","severe"],MOST=20; // 20 is the limit of the allergy service
export function ReactionPicker({id,lang,value,onChange}:{id:string;lang:Lang;value:DraftReaction[];onChange:(next:DraftReaction[])=>void}){
 const t=dict[lang];
 const change=(i:number,part:Partial<DraftReaction>)=>onChange(value.map((r,j)=>j===i?{...r,...part}:r));
 const chosen=new Set(value.filter(r=>r.system===REACTION_SYSTEM).map(r=>r.code));
 const add=(code:string)=>{if(code)onChange([...value,{system:REACTION_SYSTEM,code,display:REACTIONS[code]?.[lang]??"",severity:""}]);};
 return <div className="field-wide">
  <Field label={t.reactionAdd} lang={lang} optional><select id={id} value="" disabled={value.length>=MOST} onChange={e=>add(e.target.value)}>
   <option value="">{t.pickChoose}</option>
   {Object.keys(REACTIONS).filter(code=>!chosen.has(code)).map(code=><option key={code} value={code}>{REACTIONS[code]![lang]}</option>)}
   <option value={OTHER_REACTION}>{t.reactionOther}</option></select></Field>
  {value.length>0&&<ul className={css.chosen}>{value.map((r,i)=>{const name=reactionName(r,lang);return <li key={i}>
   {inWords(r)?<Field label={t.reactionWords} lang={lang} required><input id={id+"-w"+i} value={r.display} maxLength={200} spellCheck autoComplete="off" onChange={e=>change(i,{display:e.target.value})}/></Field>
    :<strong>{name}</strong>}
   <Field label={t.severity} lang={lang} optional><select id={id+"-v"+i} value={r.severity} onChange={e=>change(i,{severity:e.target.value})}>
    <option value="">{t.none}</option>{SEVERITY.map(s=><option key={s} value={s}>{stateLabel(s,lang)}</option>)}</select></Field>
   <button type="button" className={actions.secondary} aria-label={t.pickRemove+(inWords(r)&&!r.display?"":": "+name)} onClick={()=>onChange(value.filter((_,j)=>j!==i))}><X className="icon-md" aria-hidden="true"/>{t.pickRemove}</button>
  </li>;})}</ul>}
 </div>;
}
