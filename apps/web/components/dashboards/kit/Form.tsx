"use client";
/** Shared form layout of the staff screens, used by most workbenches: titled groups of fields in one to three columns. Presentation only. */
import {useId,type ReactNode,type ReactElement,cloneElement} from "react";
import {CircleAlert} from "lucide-react";

type Lang="en"|"fr";
const REQUIRED={en:"required",fr:"obligatoire"};
const OPTIONAL={en:"(optional)",fr:"(facultatif)"};

/** A titled group of fields: one column until two readable 280px fields fit when columns={2} (three 240px fields with columns={3}). Long settings: one section, one save. */
export function FormSection({legend,columns=1,note,children}:{legend:string;columns?:1|2|3;note?:ReactNode;children?:ReactNode}){
 return <fieldset className="form-section" data-columns={columns}><legend>{legend}</legend>{note&&<p className="form-note">{note}</p>}{children}</fieldset>;
}

/** Explains the required mark once, at the top of a form. */
export function RequiredNote({lang}:{lang:Lang}){
 return <p className="form-note"><span className="form-required" aria-hidden="true">*</span> {lang==="fr"?"Champ obligatoire":"Required field"}</p>;
}

/** A checkbox with its label beside it and its error below. */
/** `help`: the "?" of the label, beside it and outside it, so that pressing it does not tick the box. */
export function CheckField({label,lang,checked,onChange,required,error,id,help}:{help?:ReactNode;label:string;lang:Lang;checked:boolean;onChange:(v:boolean)=>void;required?:boolean;error?:string|null;id?:string}){
 const generatedId=useId(),own=id??generatedId,errorId=error?own+"-error":undefined;
 const line=<label htmlFor={own} data-required-marker="managed"><input id={own} type="checkbox" checked={checked} required={required} aria-invalid={error?true:undefined} aria-describedby={errorId} onChange={e=>onChange(e.target.checked)}/>
   <span>{label}{required&&<span className="form-required" aria-hidden="true"> *</span>}{required&&<span className="visually-hidden"> ({REQUIRED[lang]})</span>}</span></label>;
 return <div className="field-check">
  {help?<div className="field-name">{line}{help}</div>:line}
  {error&&<span id={errorId} className="field-error">{error}</span>}
 </div>;
}

/**
 * Visible label, required mark or "(optional)", hint and inline error wired to one control by id and aria-describedby.
 * The control keeps its own value, handlers and name; Field only adds id, required and the ARIA links.
 */
export function Field({label,lang,required,optional,hint,error,wide,help,children}:{
 /** The "?" that explains the field; it stands after the label, outside it. */help?:ReactNode;
 label:string;lang:Lang;required?:boolean;optional?:boolean;hint?:string;error?:string|null;wide?:boolean;children:ReactElement<Record<string,unknown>>;
}){
 const generatedId=useId();
 const id=typeof children.props.id==="string"&&children.props.id.trim()?children.props.id:generatedId;
 const isRequired=required??Boolean(children.props.required);
 const hintId=hint?id+"-hint":undefined,errorId=error?id+"-error":undefined;
 const existingDescription=typeof children.props["aria-describedby"]==="string"?children.props["aria-describedby"].split(/\s+/):[];
 const describedBy=[...new Set([...existingDescription,hintId,errorId].filter(Boolean))].join(" ")||undefined;
 const line=<label htmlFor={id} data-required-marker="managed">{label}{isRequired&&<span className="form-required" aria-hidden="true"> *</span>}{isRequired&&<span className="visually-hidden"> ({REQUIRED[lang]})</span>}{optional&&!isRequired&&<span className="field-optional"> {OPTIONAL[lang]}</span>}</label>;
 return <div className={"field"+(wide?" field-wide":"")}>
  {help?<div className="field-name">{line}{help}</div>:line}
  {cloneElement(children,{id,required:isRequired,"aria-invalid":error?true:children.props["aria-invalid"],"aria-describedby":describedBy})}
  {hint&&<span id={hintId} className="field-hint">{hint}</span>}
  {error&&<span id={errorId} className="field-error">{error}</span>}
 </div>;
}

/** Server or submit error (the summary), kept inside the form until the next attempt. Field errors stay next to their fields. */
export function FormError({message}:{message?:string|null}){
 return message?<div role="alert" className="form-error"><CircleAlert aria-hidden="true"/><span>{message}</span></div>:null;
}

/**
 * Action bar of a form or section: the one primary (filled, submits) first in reading and keyboard order, then secondary.
 * Give icon a lucide icon; pass secondary buttons with the kit Button (variant secondary, quiet or danger).
 */
export function FormActions({primary,icon,busy,busyLabel,disabled,secondary,primaryClassName,sticky}:{primary:string;icon?:ReactNode;primaryClassName?:string;busy?:boolean;busyLabel?:string;disabled?:boolean;secondary?:ReactNode;sticky?:boolean}){
 return <div className="form-actions" data-sticky={sticky?"":undefined}><button type="submit" className={primaryClassName??"button-primary"} disabled={disabled||busy} aria-busy={busy||undefined}>{icon}{busy?(busyLabel??primary):primary}</button>{secondary}</div>;
}
