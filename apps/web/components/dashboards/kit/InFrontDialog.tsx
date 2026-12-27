"use client";
/** The one dialog for a task opened in front of a page. Its close rules are in in-front-dialog.ts: unsaved words are asked about first, and a dialog
 * never closes while a command is being sent. */
import React,{useCallback,useContext,useEffect,useId,useRef,useState,type ComponentType,type KeyboardEvent,type MouseEvent,type ReactNode,type RefObject} from "react";
import {TriangleAlert,UserRound,X} from "lucide-react";
import {containDialogFocus} from "../../../lib/ui/dialog";
import {useConfirmDialog,type ConfirmRequest} from "./Controls";
import {InFrontContext,useInFrontConfirm,type InFrontCtx,type InFrontQuestion} from "./in-front-context";
import {decideClose,IN_FRONT_TEXT,type CloseReason} from "./in-front-dialog";
import styles from "./in-front-dialog.module.css";

type Icon=ComponentType<{"aria-hidden"?:boolean|"true";size?:number}>;
export type InFrontSize="simple"|"form"|"wide";
export type InFrontPlacement="center"|"side";

export type {InFrontQuestion};
export {useInFrontConfirm};
type Ctx=InFrontCtx;
/** Inside an InFrontDialog: close() after a confirmed save, markSaved() to clear the unsaved-input guard but stay open. */
export function useInFrontClose(){return useContext(InFrontContext);}
/** Hands the enclosing InFrontDialog's question bar to a render function (null outside one), for handlers defined above the dialog. */
export function WithInFrontConfirm({children}:{children:(confirm:((q:InFrontQuestion)=>Promise<boolean>)|null)=>ReactNode}){return <>{children(useInFrontConfirm())}</>;}
/**
 * useConfirmDialog for a screen whose actions run both on the page and inside an InFrontDialog: render {dialog} once on the
 * page and {bridge} inside the InFrontDialog. While that dialog is open, ask() uses its inline question bar (no stacked modal);
 * otherwise the usual ConfirmDialog.
 */
export function useInFrontAwareConfirm(lang:"en"|"fr"="en"){
 const {ask:askModal,dialog}=useConfirmDialog(lang);
 const inFront=useRef<((q:InFrontQuestion)=>Promise<boolean>)|null>(null);
 const ask=useCallback((q:ConfirmRequest|string)=>{
  const request:ConfirmRequest=typeof q==="string"?{message:q,tone:"danger"}:q;
  return inFront.current?inFront.current(request):askModal(request);
 },[askModal]);
 return {ask,dialog,bridge:<InFrontConfirmBridge target={inFront}/>};
}
/** Lends the enclosing InFrontDialog's question bar to a handler defined above it (in a ref), so a confirmation asked
 * while the dialog is open shows in that dialog instead of stacking a second modal. Cleared when the dialog closes. */
export function InFrontConfirmBridge({target}:{target:{current:((q:InFrontQuestion)=>Promise<boolean>)|null}}){
 const confirm=useInFrontConfirm();
 useEffect(()=>{target.current=confirm;return()=>{target.current=null;};},[confirm,target]);
 return null;
}

/** What a host-mode dialog hands its own markup: a close request that honours the guards, and the bar to place in its footer. */
export type InFrontHostApi={requestClose:(reason:CloseReason)=>void;bar:ReactNode};

const FIELD="input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled)";

/**
 * Opens a task in front of the page: a native modal <dialog> (page behind inert and dimmed), centred below the app top bar,
 * a full-screen sheet at 600px and below. Tab stays inside; focus returns to the trigger. Escape, the backdrop and the close
 * button ask before throwing away typed input (an inline bar, never a second modal, per v2.2 D01). A busy dialog cannot close.
 * Pass patient for every clinical task: the dialog covers the page's patient banner, so it repeats the patient in its header.
 * host: the caller draws its own panel (the owner's consultation drawer); this component adds only the behaviour, and
 * children is a function that receives requestClose and the bar to show.
 */
export function InFrontDialog({
 open,onClose,title,description,patient,icon:I,size="form",placement="center",dirty,saved,busy=false,dismissible=true,
 initialFocus="first-field",returnFocusRef,footer,lang="en",host=false,hostProps,children,
}:{
 open:boolean;
 onClose:(reason:CloseReason)=>void;
 title:string;
 description?:ReactNode;
 patient?:{name:string;detail?:string};
 icon?:Icon;
 size?:InFrontSize;
 placement?:InFrontPlacement;
 /** Leave undefined to track typing inside the dialog automatically. */
 dirty?:boolean;
 /** Turns true when the server confirmed a save: clears the unsaved-input guard (typing afterwards sets it again). */
 saved?:boolean;
 busy?:boolean;
 dismissible?:boolean;
 initialFocus?:"first-field"|"close"|RefObject<HTMLElement|null>;
 returnFocusRef?:RefObject<HTMLElement|null>;
 footer?:ReactNode;
 lang?:"en"|"fr";
 host?:boolean;
 /** Extra attributes for the host <dialog> (for example data-clinical-drawer). */
 hostProps?:Record<`data-${string}`,string>;
 children?:ReactNode|((api:InFrontHostApi)=>ReactNode);
}){
 const t=IN_FRONT_TEXT[lang];
 const ref=useRef<HTMLDialogElement>(null);
 const bodyRef=useRef<HTMLDivElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);
 const keepRef=useRef<HTMLButtonElement>(null);
 const trigger=useRef<HTMLElement|null>(null);
 const openRef=useRef(open);
 const pressedOnBackdrop=useRef(false);
 const [typed,setTyped]=useState(false);
 // Typed input is noted here at once, without rendering, and becomes state in the bubble phase (see onInput below).
 const typedNow=useRef(false);
 const forgetTyped=useCallback(()=>{typedNow.current=false;setTyped(false);},[]);
 const [asking,setAsking]=useState(false);
 const [question,setQuestion]=useState<(InFrontQuestion&{resolve:(ok:boolean)=>void})|null>(null);
 const titleId=useId(),descId=useId(),patientId=useId(),askId=useId();
 const isDirty=dirty??typed;
 openRef.current=open;

 const restoreFocus=useCallback(()=>{
  const target=[trigger.current,returnFocusRef?.current].find(el=>el&&el.isConnected);
  if(target){target.focus();return;}
  const heading=document.querySelector<HTMLElement>("main h1, h1");
  if(heading){if(!heading.hasAttribute("tabindex"))heading.tabIndex=-1;heading.focus();}
 },[returnFocusRef]);
 const restoreRef=useRef(restoreFocus);restoreRef.current=restoreFocus;

 useEffect(()=>{
  const dialog=ref.current;
  if(!dialog)return;
  if(open&&!dialog.open){
   trigger.current=document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:null;
   forgetTyped();setAsking(false);
   if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","");
   const scope=host?dialog:bodyRef.current;
   const first=initialFocus==="first-field"?scope?.querySelector<HTMLElement>(FIELD):initialFocus==="close"?null:initialFocus.current;
   (first??closeRef.current??dialog.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
  }else if(!open&&dialog.open){
   dialog.close();
   restoreFocus();
  }
 },[open]); // eslint-disable-line react-hooks/exhaustive-deps -- open is the only trigger; refs are read at that moment

 // Unmounted while open (the caller stops rendering it, or a route change): never leave the page inert, and give focus back.
 // The element is kept here: React empties `ref` before this runs. Somewhere else already chosen by the page keeps the focus.
 useEffect(()=>{const dialog=ref.current;return()=>{if(!dialog?.open)return;if(typeof dialog.close==="function")dialog.close();else dialog.removeAttribute("open");if(!document.activeElement||document.activeElement===document.body||dialog.contains(document.activeElement))restoreRef.current();};},[]);

 useEffect(()=>{if(asking||question)keepRef.current?.focus();},[asking,question]);
 useEffect(()=>{if(saved)forgetTyped();},[saved,forgetTyped]);
 // A question still open when the dialog closes is answered "no".
 useEffect(()=>{if(!open&&question){question.resolve(false);setQuestion(null);}},[open,question]);

 const request=useCallback((reason:CloseReason)=>{
  if(question)return;
  const decision=decideClose({reason,dirty:isDirty||(dirty===undefined&&typedNow.current),busy,dismissible});
  if(decision==="close"){setAsking(false);forgetTyped();onClose(reason);}
  else if(decision==="ask")setAsking(true);
 },[isDirty,dirty,busy,dismissible,onClose,question,forgetTyped]);

 const answer=(ok:boolean)=>{if(!question)return;question.resolve(ok);setQuestion(null);};
 const ctx:Ctx={
  close:()=>{forgetTyped();setAsking(false);onClose("done");},
  markSaved:forgetTyped,
  confirm:q=>new Promise<boolean>(resolve=>{setAsking(false);setQuestion({...q,resolve});}),
 };

 function onKeyDown(event:KeyboardEvent<HTMLDialogElement>){
  if(event.key==="Escape"){
   // Stop the browser's own close request so unsaved input is never lost to a second Escape press.
   event.preventDefault();event.stopPropagation();
   if(question)answer(false);else if(asking)setAsking(false);else request("escape");
   return;
  }
  containDialogFocus(event);
 }
 function onMouseDown(event:MouseEvent<HTMLDialogElement>){pressedOnBackdrop.current=event.target===ref.current;}
 function onClick(event:MouseEvent<HTMLDialogElement>){
  // Only a press that starts and ends on the backdrop counts: dragging a text selection out of a field must not close.
  if(!host&&event.target===ref.current&&pressedOnBackdrop.current)request("backdrop");
  pressedOnBackdrop.current=false;
 }
 function onNativeClose(){
  // A close the component did not ask for (Android back, form method="dialog"): put it back if input would be lost.
  if(!openRef.current)return;
  const decision=decideClose({reason:"escape",dirty:isDirty||(dirty===undefined&&typedNow.current)||question!==null,busy,dismissible});
  if(decision==="close"){onClose("escape");restoreFocus();return;}
  ref.current?.showModal();
  if(decision==="ask"&&!question)setAsking(true);
 }

 const bar=question?<div className={styles.ask} role="group" aria-labelledby={askId} data-in-front-question="">
   <p id={askId} className={styles.askText} role="alert"><TriangleAlert aria-hidden="true"/><span><strong>{question.title}</strong>{question.patientName?<> · {question.patientName}</>:null} {question.message}</span></p>
   <div className={styles.actions}>
    <button ref={keepRef} type="button" className="button-secondary" disabled={busy} onClick={()=>answer(false)}>{question.cancelLabel??t.cancel}</button>
    <button type="button" className={question.tone==="danger"?"button-danger":"button-primary"} disabled={busy} onClick={()=>answer(true)}>{question.confirmLabel??t.confirm}</button>
   </div>
  </div>
  :asking?<div className={styles.ask} role="group" aria-labelledby={askId}>
   <p id={askId} className={styles.askText} role="alert"><TriangleAlert aria-hidden="true"/><span><strong>{t.discardTitle}</strong> {t.discardBody}</span></p>
   <div className={styles.actions}>
    <button ref={keepRef} type="button" className="button-secondary" onClick={()=>setAsking(false)}>{t.keep}</button>
    <button type="button" className="button-danger" onClick={ctx.close}>{t.discard}</button>
   </div>
  </div>:null;

 const common={
  ref,
  "data-in-front":"",
  "aria-busy":busy||undefined,
  onKeyDown,
  onCancel:(e:React.SyntheticEvent<HTMLDialogElement>)=>{e.preventDefault();if(question)answer(false);else if(asking)setAsking(false);else request("escape");},
  onClose:onNativeClose,
  onMouseDown,
  onClick,
  // Capture: a note only, no render. A render here would put the old value back into a controlled field before that field's own change
  // handler has run; React would then see no change and drop the first key press (or a whole pasted text).
  onInputCapture:()=>{typedNow.current=true;},
  // Bubble: the same pass as the field's own change, so both land in one render.
  onInput:()=>{if(dirty===undefined)setTyped(true);},
 };

 if(host)return <dialog {...common} {...hostProps} className={styles.host} aria-label={title}>
  <InFrontContext.Provider value={ctx}>{open?(typeof children==="function"?children({requestClose:request,bar}):children):null}</InFrontContext.Provider>
 </dialog>;

 return <dialog
  {...common}
  className={styles.dialog}
  data-size={size}
  data-placement={placement}
  aria-labelledby={titleId}
  aria-describedby={[description?descId:"",patient?patientId:""].filter(Boolean).join(" ")||undefined}
 >
  <div className={styles.frame}>
   <header className={styles.head}>
    <div className={styles.headText}>
     <h2 id={titleId} className={styles.title}>{I&&<I aria-hidden="true"/>}<span>{title}</span></h2>
     {patient&&<p id={patientId} className={styles.patient}><UserRound aria-hidden="true"/><span><strong>{patient.name}</strong>{patient.detail?<> · {patient.detail}</>:null}</span></p>}
     {description&&<div id={descId} className={styles.sub}>{description}</div>}
    </div>
    {dismissible&&<button ref={closeRef} type="button" className={styles.close} disabled={busy} onClick={()=>request("close")} aria-label={t.close}><X aria-hidden="true"/></button>}
   </header>
   <div ref={bodyRef} className={styles.body}>
    <InFrontContext.Provider value={ctx}>{open?(typeof children==="function"?children({requestClose:request,bar:null}):children):null}</InFrontContext.Provider>
   </div>
   {bar??(footer?<div className={styles.foot}><div className={styles.actions}>{footer}</div></div>:null)}
  </div>
 </dialog>;
}

/**
 * Drop-in for <details><summary>Label</summary>form</details>: a button that opens the content in front of the page.
 * The content mounts only while open, so cameras, timers and half-typed forms are released on close.
 */
export function InFrontDisclosure({
 label,icon:I,variant="secondary",title,onOpenChange,defaultOpen=false,triggerDisabled,closeSignal,children,...dialog
}:{
 label:ReactNode;
 icon?:Icon;
 variant?:"primary"|"secondary"|"quiet"|"danger";
 title:string;
 onOpenChange?:(open:boolean)=>void;
 defaultOpen?:boolean;
 triggerDisabled?:boolean;
 /** Change this value (for example a counter bumped after a confirmed save) to close the dialog from outside. */
 closeSignal?:number;
 children:ReactNode;
}&Omit<Parameters<typeof InFrontDialog>[0],"open"|"onClose"|"title"|"children"|"icon"|"returnFocusRef">){
 const [open,setOpen]=useState(defaultOpen);
 const button=useRef<HTMLButtonElement>(null);
 const set=(next:boolean)=>{setOpen(next);onOpenChange?.(next);};
 const lastSignal=useRef(closeSignal);
 useEffect(()=>{if(closeSignal!==lastSignal.current){lastSignal.current=closeSignal;if(open)set(false);}},[closeSignal]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new signal closes
 const outer=useContext(InFrontContext);
 // Already inside an open InFrontDialog: show the content in place (with its title) instead of stacking a second modal.
 // Its own close() does nothing there, so a save inside it never closes the outer dialog; questions use the outer bar.
 if(outer.confirm)return <section className={styles.nested} aria-label={title} data-in-front-nested="">
  <h3 className={styles.nestedTitle}>{I&&<I aria-hidden="true"/>}<span>{title}</span></h3>
  {dialog.description&&<div className={styles.sub}>{dialog.description}</div>}
  <InFrontContext.Provider value={{close:()=>{},markSaved:()=>{},confirm:outer.confirm}}>{children}</InFrontContext.Provider>
 </section>;
 return <>
  <button ref={button} type="button" className={"button-"+variant} aria-haspopup="dialog" aria-expanded={open} disabled={triggerDisabled} onClick={()=>set(true)}>{I&&<I aria-hidden="true"/>}{label}</button>
  <InFrontDialog {...dialog} icon={I} title={title} open={open} onClose={()=>set(false)} returnFocusRef={button}>{children}</InFrontDialog>
 </>;
}

/** Same breakpoint as the full-screen sheet in in-front-dialog.module.css. False on the server and before the first effect. */
const PHONE_QUERY="(max-width:600px),(max-height:480px)";
export function usePhoneSheet(){
 const [phone,setPhone]=useState(false);
 useEffect(()=>{
  if(typeof window.matchMedia!=="function")return;
  const query=window.matchMedia(PHONE_QUERY);
  const sync=()=>setPhone(query.matches);
  sync();query.addEventListener("change",sync);
  return()=>query.removeEventListener("change",sync);
 },[]);
 return phone;
}

/**
 * For a screen that is already a list-and-detail split on larger screens: the detail stays in place there, and on a phone
 * (where the split stacks and the detail would land below the list) it opens as a full-screen sheet when the user picks a row.
 */
export function PhoneSheet({open,onClose,children,...dialog}:{open:boolean;onClose:()=>void;children:ReactNode}&Omit<Parameters<typeof InFrontDialog>[0],"open"|"onClose"|"children">){
 const phone=usePhoneSheet();
 if(!phone)return <>{children}</>;
 return <InFrontDialog {...dialog} open={open} onClose={()=>onClose()}>{children}</InFrontDialog>;
}
