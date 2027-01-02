"use client";
/**
 * The doses of one day as four small boxes: morning, afternoon, evening, night (owner's wish OW4, launch test 28 December 2026). "1 · 1 · · 1" of a
 * 500 mg tablet is 500 mg three times a day: the form writes the dose and the frequency from the boxes, and the total from them and the days.
 * One order carries one dose and one frequency, so the number is the same at each time; the times at which a ward gives the doses stay the
 * hospital's round times. Nothing is sent from here: the dose, the frequency and the checks of the medicine service are those of the form.
 */
import styles from "./rx-line.module.css";
const T={
 en:{legend:(one:string)=>`How many each time (one = ${one})`,times:["Morning","Afternoon","Evening","Night"],
  hint:"Fill the boxes: the dose, the frequency and the total are worked out. You can still change them below.",
  uneven:"One line carries one dose: write the same number at each time, or prescribe a second line for the other amount.",
  invalid:"Write numbers only, for example 1 or 0.5.",
  noCode:(n:number)=>`The hospital's list has no value for ${n} times a day: choose the frequency below.`,
  noUnit:(one:string)=>`The hospital's unit list does not hold the unit of ${one}: write the dose and its unit below.`},
 fr:{legend:(one:string)=>`Combien à chaque prise (un = ${one})`,times:["Matin","Après-midi","Soir","Nuit"],
  hint:"Remplissez les cases : la dose, la fréquence et le total sont calculés. Vous pouvez encore les modifier ci-dessous.",
  uneven:"Une ligne porte une seule dose : écrivez le même nombre à chaque prise, ou prescrivez une seconde ligne pour l’autre quantité.",
  invalid:"Écrivez seulement des chiffres, par exemple 1 ou 0.5.",
  noCode:(n:number)=>`La liste de l’hôpital n’a pas de valeur pour ${n} fois par jour : choisissez la fréquence ci-dessous.`,
  noUnit:(one:string)=>`La liste des unités de l’hôpital ne contient pas l’unité de ${one} : écrivez la dose et son unité ci-dessous.`},
} as const;
/** `problem`: why the boxes wrote nothing ("uneven", "invalid", "noCode", "noUnit"), said under them; `times` is the number of filled boxes. */
export function DayDoseBoxes({id,lang,one,values,onChange,problem,times}:{id:string;lang:"en"|"fr";/** The strength of one tablet, as written in the medicine's name. */one:string;values:readonly string[];onChange:(values:string[])=>void;problem?:"uneven"|"invalid"|"noCode"|"noUnit"|"";times:number}){
 const t=T[lang],said=problem==="noCode"?t.noCode(times):problem==="noUnit"?t.noUnit(one):problem?t[problem]:"";
 return <fieldset className={styles.boxes} data-day-doses="" aria-describedby={id+"-hint"}>
  <legend>{t.legend(one)}</legend>
  <div className={styles.row}>{t.times.map((name,i)=><label key={name} htmlFor={id+"-"+i}>{name}
   <input id={id+"-"+i} type="text" inputMode="decimal" autoComplete="off" maxLength={4} value={values[i]??""} aria-invalid={problem==="uneven"||problem==="invalid"||undefined} aria-describedby={said?id+"-said":undefined}
    onChange={e=>onChange(values.map((v,k)=>k===i?e.target.value:v))}/></label>)}</div>
  <p id={id+"-hint"} className={styles.note}>{t.hint}</p>
  {said&&<span id={id+"-said"} className={"field-error "+styles.err} role="alert">{said}</span>}
 </fieldset>;
}
