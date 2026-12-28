"use client";
import {useId,useState,type ComponentPropsWithRef} from "react";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {NATIONAL_PLANS,diallingCode,joinPhone,phoneRemark,splitPhone,typedPhone} from "../../lib/phone-number.mjs";
import styles from "./phone-input.module.css";

type Props=Omit<ComponentPropsWithRef<"input">,"value"|"defaultValue"|"onChange"|"type">&{
 /** The number as it is saved: "+237 677112233", a number of another country with its own code, or an older number without a code. */
 value:string|null|undefined;
 /** Called with the value to save, only when the person changes the number or its code. */
 onValueChange:(value:string)=>void;
 /** The language of the page; the shell's own when left out. */
 lang?:"en"|"fr";
};

const WORDS={
 en:{code:"Country code",other:"Other",full:"+ code and number",
  national:(code:string,length:number,first:string)=>`A +${code} number has ${length} digits and starts with ${first.split("").join(" or ")}. Please check it.`,
  international:"A number has 6 to 15 digits with its country code. Please check it."},
 fr:{code:"Indicatif du pays",other:"Autre",full:"+ indicatif et numéro",
  national:(code:string,length:number,first:string)=>`Un numéro +${code} a ${length} chiffres et commence par ${first.split("").join(" ou ")}. Veuillez le vérifier.`,
  international:"Un numéro a 6 à 15 chiffres avec l’indicatif du pays. Veuillez le vérifier."},
};

/** The dialling code a phone field starts with: the hospital setting m29.phone.countryCode, read with the display profile; 237 until it is read. */
export function useDiallingCode():string{return diallingCode(useFacilityProfile().phoneCountryCode);}

/**
 * The one phone box of the platform (owner, 28 December 2026). The country code stands inside the box, before the number: the hospital's own
 * (setting m29.phone.countryCode, +237 for Cameroon) or "Other", where the whole international number is typed. It is used like <input>: same
 * id, class, required and aria-* (they go to the number box, which is first in the page so that a <label> around it names the number), with
 * `value` and `onValueChange` instead of value and onChange. A full number that is typed or pasted ("+237 677…", "00237…") gives up its code;
 * a number of another country moves the box to Other. A number saved before, without a code, is shown as it is and is rewritten only when it
 * is edited. The remark under the box (length, first digit) never refuses anything: the form's own check decides.
 */
export function PhoneInput({value,onValueChange,lang:given,id,name,form,className,disabled,readOnly,onBlur,placeholder,autoComplete,
 "aria-describedby":describedBy,...rest}:Props){
 const code=useDiallingCode(),[shell]=useShellLanguage(),lang=given??(shell==="fr"?"fr":"en"),t=WORDS[lang],remarkId=useId();
 const stored=String(value??"");
 // What is being typed, with the value it gave the page. When the page shows another value (a record opened, the form emptied), it no longer counts.
 const [draft,setDraft]=useState<{other:boolean;text:string;sent:string}|null>(null);
 const [touched,setTouched]=useState(false);
 const saved=splitPhone(stored,code);
 const now=draft&&draft.sent===stored?draft:{other:saved.other,text:saved.national};
 const put=(other:boolean,text:string)=>{
  const sent=joinPhone(other,text,code);
  setDraft({other,text,sent});
  if(sent!==stored)onValueChange(sent);
 };
 const remark=touched&&!disabled&&!readOnly?phoneRemark(now.other,now.text,code):"";
 const plan=NATIONAL_PLANS[code];
 const words=remark==="national"&&plan?t.national(code,plan.length,plan.first):remark?t.international:"";
 return <span className={styles.phone} data-phone-input={now.other?"other":"code"}>
  <input {...rest} id={id} form={form} type="tel" inputMode="tel" autoComplete={autoComplete??"off"} spellCheck={false}
   className={[className,styles.text].filter(Boolean).join(" ")} value={now.text} disabled={disabled} readOnly={readOnly}
   placeholder={placeholder??(now.other?t.full:undefined)} aria-describedby={[describedBy,words?remarkId:""].filter(Boolean).join(" ")||undefined}
   onChange={e=>{
    if(now.other){put(true,e.target.value);return;}
    const typed=typedPhone(e.target.value,code);
    put(typed.other,typed.national);
   }}
   onBlur={e=>{setTouched(true);onBlur?.(e);}}/>
  <select className={styles.code} aria-label={t.code} value={now.other?"other":"code"} disabled={disabled||readOnly} data-phone-code=""
   onChange={e=>{
    if(e.target.value==="other")put(true,now.text.trim()?joinPhone(false,now.text,code):"");
    // Back to the hospital's code: a number of that country gives up its code; another one keeps its digits, and the remark asks to check it.
    else{const own=splitPhone(joinPhone(true,now.text,code),code);put(false,own.other?now.text.replace(/^\s*(?:\+|00)\s*/,""):own.national);}
   }}>
   <option value="code">+{code}</option>
   <option value="other">{t.other}</option>
  </select>
  {name&&<input type="hidden" name={name} form={form} value={stored}/>}
  {words&&<small id={remarkId} className={styles.remark} data-phone-remark={remark}>{words}</small>}
 </span>;
}
