"use client";
import {useId,type ReactNode,type ReactElement,cloneElement} from "react";

type Lang="en"|"fr";
const REQUIRED={en:"required",fr:"obligatoire"};

/** A titled group of fields: one column until two readable 280px fields fit when columns={2}. */
export function FormSection({legend,columns=1,note,children}:{legend:string;columns?:1|2;note?:ReactNode;children?:ReactNode}){
 return <fieldset className="form-section" data-columns={columns}><legend>{legend}</legend>{note&&<p className="form-note">{note}</p>}{children}</fieldset>;
}

/** Explains the required mark once, at the top of a form. */
export function RequiredNote({lang}:{lang:Lang}){
 return <p className="form-note"><span className="form-required" aria-hidden="true">*</span> {lang==="fr"?"Champ obligatoire":"Required field"}</p>;
}

/** A checkbox with its label beside it and its error below. */
export function CheckField({label,lang,checked,onChange,required,error,id}:{label:string;lang:Lang;checked:boolean;onChange:(v:boolean)=>void;required?:boolean;error?:string|null;id?:string}){
 const generatedId=useId(),own=id??generatedId,errorId=error?own+"-error":undefined;
 return <div className="field-check">
  <label htmlFor={own} data-required-marker="managed"><input id={own} type="checkbox" checked={checked} required={required} aria-invalid={error?true:undefined} aria-describedby={errorId} onChange={e=>onChange(e.target.checked)}/>
   <span>{label}{required&&<span className="form-required" aria-hidden="true"> *</span>}{required&&<span className="visually-hidden"> ({REQUIRED[lang]})</span>}</span></label>
  {error&&<span id={errorId} className="field-error">{error}</span>}
 </div>;
}

/**
 * Label, required marker, hint and inline error wired to one control by id and aria-describedby.
 * The control keeps its own value, handlers and name; Field only adds id, required and the ARIA links.
 */
export function Field({label,lang,required,hint,error,wide,children}:{
 label:string;lang:Lang;required?:boolean;hint?:string;error?:string|null;wide?:boolean;children:ReactElement<Record<string,unknown>>;
}){
 const generatedId=useId();
 const id=typeof children.props.id==="string"&&children.props.id.trim()?children.props.id:generatedId;
 const isRequired=required??Boolean(children.props.required);
 const hintId=hint?id+"-hint":undefined,errorId=error?id+"-error":undefined;
 const existingDescription=typeof children.props["aria-describedby"]==="string"?children.props["aria-describedby"].split(/\s+/):[];
 const describedBy=[...new Set([...existingDescription,hintId,errorId].filter(Boolean))].join(" ")||undefined;
 return <div className={"field"+(wide?" field-wide":"")}>
  <label htmlFor={id} data-required-marker="managed">{label}{isRequired&&<span aria-hidden="true" style={{color:"var(--danger)"}}> *</span>}{isRequired&&<span className="visually-hidden"> ({REQUIRED[lang]})</span>}</label>
  {cloneElement(children,{id,required:isRequired,"aria-invalid":error?true:children.props["aria-invalid"],"aria-describedby":describedBy})}
  {hint&&<span id={hintId} className="field-hint">{hint}</span>}
  {error&&<span id={errorId} className="field-error">{error}</span>}
 </div>;
}

/** Server or submit error kept inside the form until the next attempt. */
export function FormError({message}:{message?:string|null}){
 return message?<div role="alert" className="field-error" style={{background:"var(--danger-bg)",border:"1px solid var(--danger)",borderRadius:"var(--radius-sm)",padding:"12px 16px"}}>{message}</div>:null;
}

/** Action bar: primary first in reading, keyboard and visual order on every screen. Primary shows a busy state. */
export function FormActions({primary,icon,busy,busyLabel,disabled,secondary,primaryClassName,sticky}:{primary:string;icon?:ReactNode;primaryClassName?:string;busy?:boolean;busyLabel?:string;disabled?:boolean;secondary?:ReactNode;sticky?:boolean}){
 return <div className="form-actions" data-sticky={sticky?"":undefined}><button type="submit" className={primaryClassName} disabled={disabled||busy} aria-busy={busy||undefined}>{icon}{busy?(busyLabel??primary):primary}</button>{secondary}</div>;
}
