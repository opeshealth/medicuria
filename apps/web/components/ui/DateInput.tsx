"use client";
import {useEffect,useId,useRef,useState,type ComponentPropsWithRef,type CSSProperties} from "react";
import {CalendarDays,Clock} from "lucide-react";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {dateInputPlaceholder,dateInputText,dateOutside,dateProblemWords,readDateInput,typeDateInput,type DateInputKind} from "../../lib/date-input";
import styles from "./date-input.module.css";

type Props=ComponentPropsWithRef<"input">;

/**
 * The one date and time box of the platform. It is used exactly like <input>: same props, same onChange event, same value ("YYYY-MM-DD", or
 * "YYYY-MM-DDTHH:MM" for datetime-local, "HH:MM" for time), so nothing sent to a service changes. The browser's own date box shows the order of the browser's
 * language (12/22/2026 on an English PC); this one shows and accepts the hospital's date format and 12 or 24 hour settings. Any other `type` is a plain input,
 * so a form that chooses the type per field can use it for every field.
 */
export function DateInput(props:Props){
 return props.type==="date"||props.type==="datetime-local"||props.type==="time"?<DateBox {...props} kind={props.type as DateInputKind}/>:<input {...props}/>;
}

// The browser's date input is kept, invisible, under the calendar button: it holds the value (forms, limits, onChange) and opens the calendar.
const UNDER:CSSProperties={position:"absolute",insetBlockEnd:0,insetInlineEnd:0,inlineSize:44,minInlineSize:0,blockSize:"100%",minBlockSize:0,margin:0,padding:0,border:0,opacity:0,pointerEvents:"none"};
const setNative=(el:HTMLInputElement,value:string)=>{
 if(el.value===value)return;
 // The prototype's setter, so that React sees the change and calls onChange as if the person had used the browser's box.
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set?.call(el,value);
 el.dispatchEvent(new Event("input",{bubbles:true}));
};

/** Date and time typed in the hospital's own format, with the browser's calendar behind a button. The page always gets the standard value. */
function DateBox({kind,type,value,defaultValue,onChange,name,min,max,step,form,required,disabled,readOnly,ref,id,className,style,onKeyDown,onBlur,onFocus,placeholder,size,
 "aria-describedby":describedBy,"aria-invalid":ariaInvalid,...rest}:Props&{kind:DateInputKind}){
 const format=useFacilityProfile().values,[lang]=useShellLanguage(),errorId=useId();
 const native=useRef<HTMLInputElement>(null),box=useRef<HTMLInputElement|null>(null),opening=useRef(false);
 const [held,setHeld]=useState(String(defaultValue??"")); // the value of a box whose form does not hold it
 const [draft,setDraft]=useState<string|null>(null); // what is being typed; null when the box shows the stored value
 const [touched,setTouched]=useState(false);
 const stored=String((value===undefined?held:value)??"");
 const text=draft??dateInputText(stored,kind,format);
 const parsed=draft?readDateInput(draft,kind,format):null;
 const problem=draft&&!parsed?{why:"format" as const}:dateOutside(parsed??stored,min,max);
 const words=problem?dateProblemWords(problem,kind,format,lang):"";
 // The browser refuses to submit the form with these words, never with a value the person did not type.
 useEffect(()=>{box.current?.setCustomValidity(words);},[words]);
 // A new value from the page (another day chosen, a record opened) replaces an unfinished one.
 useEffect(()=>{if(stored&&document.activeElement!==box.current)setDraft(null);},[stored]);
 // data-* marks stay on the element that holds the value; labels, titles and the rest belong to the box the person uses.
 const marks:Record<string,unknown>={},own:Record<string,unknown>={};
 for(const [k,v] of Object.entries(rest))(k.startsWith("data-")?marks:own)[k]=v;
 const put=(next:string)=>{if(native.current)setNative(native.current,next);};
 const settle=()=>{
  if(draft===null)return;
  setTouched(true);
  if(!draft.trim()||parsed){put(parsed??"");setDraft(null);}
  else put(""); // an unfinished date is no date; the words under the box say how to write it
 };
 const openCalendar=()=>{
  const el=native.current;if(!el)return;
  opening.current=true;
  try{el.showPicker();}catch{el.focus();} // focus alone opens it in a browser without showPicker
 };
 const shown=touched&&words;
 return <div className={styles.date} data-date-input={kind}>
  <input {...own} ref={el=>{box.current=el;if(typeof ref==="function")ref(el);else if(ref)ref.current=el;}} id={id} type="text" inputMode={format.timeFormat==="12H"&&kind!=="date"?"text":"numeric"}
   autoComplete={rest.autoComplete??"off"} spellCheck={false} size={size??(kind==="date"?11:kind==="time"?8:18)} className={[className,styles.text].filter(Boolean).join(" ")} style={style}
   placeholder={placeholder??dateInputPlaceholder(kind,format,lang)} value={text} required={required} disabled={disabled} readOnly={readOnly} form={form}
   aria-invalid={shown?true:ariaInvalid} aria-describedby={[describedBy,shown?errorId:""].filter(Boolean).join(" ")||undefined}
   onChange={e=>{
    const next=typeDateInput(text,e.target.value,kind,format),read=readDateInput(next,kind,format);
    setDraft(next);
    if(read||!next.trim()){put(read??"");setTouched(false);}
   }}
   onFocus={onFocus} onBlur={e=>{settle();onBlur?.(e);}} onKeyDown={e=>{if(e.key==="Enter")settle();onKeyDown?.(e);}}/>
  <button type="button" className={styles.open} disabled={disabled||readOnly} aria-label={kind==="time"?(lang==="fr"?"Choisir l’heure":"Choose the time"):lang==="fr"?"Ouvrir le calendrier":"Open the calendar"} onClick={openCalendar}>{kind==="time"?<Clock aria-hidden="true"/>:<CalendarDays aria-hidden="true"/>}</button>
  <input {...marks} ref={native} type={type} name={name} form={form} value={value===undefined?held:stored} min={min} max={max} step={step} disabled={disabled} readOnly={readOnly} tabIndex={-1} aria-hidden="true" style={UNDER}
   onFocus={()=>{if(!opening.current)box.current?.focus();}} onBlur={()=>{opening.current=false;}}
   onChange={e=>{
    setHeld(e.target.value);
    if(document.activeElement!==box.current)setDraft(null); // chosen in the calendar
    onChange?.(e);
   }}/>
  {shown&&<span id={errorId} role="alert" className={styles.error}>{words}</span>}
 </div>;
}
