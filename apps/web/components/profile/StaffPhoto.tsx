"use client";
/**
 * The photo of a member of staff: shown, added, replaced, removed and, where the hospital asks for it, confirmed by Human Resources. One component for
 * My profile and the staff file. Initials stand where there is no photo. The staff service checks the file and every right again (StaffPhotoService).
 */
import {Camera,Check,Trash2,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {call,newKey} from "../../lib/hr/client";
import {attemptFor,isPicture,PHOTO_CHANGED,photoPath,photoRefusal,sendPhoto,sizeWords} from "../../lib/hr/staff-photo";
import type {Attempt,PhotoView,WaitingPhoto} from "../../lib/hr/staff-photo";
import {ConfirmDialog} from "../dashboards/kit";
import {Field} from "../dashboards/kit/Form";
import {errorText} from "./profile-ui";
import type {Lang} from "./profile-ui";
import s from "./staff-photo.module.css";

export const initialsOf=(given?:string|null,family?:string|null)=>((given??"").trim()[0]??"").toUpperCase()+((family??"").trim()[0]??"").toUpperCase();
export const tellPhotoChanged=()=>window.dispatchEvent(new Event(PHOTO_CHANGED));

/** Null staffId: the signed-in person. Undefined: nothing is asked. */
export function useStaffPhoto(staffId:string|null|undefined){
 const [view,setView]=useState<PhotoView|null>(null),[lost,setLost]=useState(false),[tick,setTick]=useState(0);
 useEffect(()=>{const again=()=>setTick(x=>x+1);window.addEventListener(PHOTO_CHANGED,again);return()=>window.removeEventListener(PHOTO_CHANGED,again);},[]);
 useEffect(()=>{setView(null);},[staffId]);
 useEffect(()=>{
  if(staffId===undefined)return;
  const c=new AbortController();
  void call<PhotoView>("GET",photoPath(staffId),{signal:c.signal}).then(r=>{if(c.signal.aborted)return;setLost(!r.ok);if(r.ok)setView(r.data);});
  return()=>c.abort();
 },[staffId,tick]);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 const url=view?.photo?.dataUrl;
 return {view,lost,reload,picture:isPicture(url)?url:null};
}
/** The picture, or the initials. Fills the frame it stands in. */
export function StaffFace({picture,name,initials}:{picture:string|null;name:string;initials:string}){
 return picture?<img className={s.face} src={picture} alt={name}/>:<span aria-hidden="true">{initials}</span>;
}

export function StaffPhotoEditor({staffId,lang,given,family}:{staffId:string|null;lang:Lang;given:string;family:string}){
 const fr=lang==="fr",t=(en:string,f:string)=>fr?f:en;
 const {view,lost,reload,picture}=useStaffPhoto(staffId);
 const [busy,setBusy]=useState(false),[said,setSaid]=useState<{bad:boolean;text:string}|null>(null),[removing,setRemoving]=useState(false),[why,setWhy]=useState<string|null>(null);
 const file=useRef<HTMLInputElement>(null),attempt=useRef<Attempt|null>(null),keys=useRef<Record<string,string>>({});
 const name=`${given} ${family}`.trim(),base=photoPath(staffId);
 if(lost&&!view)return <p className={s.note} role="alert">{t("The photo did not answer.","La photo n’a pas répondu.")} <button type="button" className="button-secondary" onClick={reload}>{t("Try again","Réessayer")}</button></p>;
 if(!view)return <p className={s.note} role="status">{t("Loading the photo…","Chargement de la photo…")}</p>;
 const waiting=isPicture(view.waiting?.dataUrl)?view.waiting:null;
 const refuse=(code:string,fallback:string)=>setSaid({bad:true,text:photoRefusal(code,view.maxBytes,fr)??fallback});
 async function choose(f:File|undefined){
  if(!f||!view)return;
  if(f.size>view.maxBytes){refuse("photo_too_large","");return;}
  setBusy(true);setSaid(null);attempt.current=attemptFor(attempt.current,f);
  const r=await sendPhoto(staffId,f,attempt.current.key);
  setBusy(false);
  if(!r.ok){refuse(r.code,errorText(r,lang));return;}
  attempt.current=null;
  setSaid({bad:false,text:r.data.status==="WAITING"?t("Photo sent. Human Resources will confirm it.","Photo envoyée. Les Ressources humaines vont la confirmer."):t("Photo saved.","Photo enregistrée.")});
  tellPhotoChanged();
 }
 async function act(path:string,body:object,done:string){
  const of=path+JSON.stringify(body);keys.current[of]??=newKey();
  setBusy(true);setSaid(null);
  const r=await call("POST",path,{key:keys.current[of],body});
  setBusy(false);setRemoving(false);
  if(!r.ok){refuse(r.code,errorText(r,lang));if(r.code==="stale_version")tellPhotoChanged();return;}
  delete keys.current[of];setWhy(null);setSaid({bad:false,text:done});tellPhotoChanged();
 }
 // Only for the photo of somebody else: nobody confirms their own, so "me" has no such address.
 const decide=(approve:boolean,note?:string)=>waiting&&staffId&&void act(`staff/${staffId}/photo/decision`,{photoId:waiting.id,expectedVersion:waiting.version,approve,note:note?.trim()||null},approve?t("Photo confirmed.","Photo confirmée."):t("Photo refused.","Photo refusée."));
 return <div className={s.box}>
  <div className={s.frame}><StaffFace picture={picture} name={name} initials={initialsOf(given,family)}/></div>
  {waiting&&<div className={s.frame}><img className={s.face} src={waiting.dataUrl} alt={t(`Photo of ${name} waiting for confirmation`,`Photo de ${name} en attente de confirmation`)}/></div>}
  <div className={s.side}>
   {waiting&&<p role="status"><b>{t("The new photo waits for Human Resources.","La nouvelle photo attend les Ressources humaines.")}</b></p>}
   {view.mayChange?<p className={s.note}>{t(`JPEG or PNG, at most ${sizeWords(view.maxBytes,false)}. Only a small copy is kept, without the place where it was taken.`,`JPEG ou PNG, ${sizeWords(view.maxBytes,true)} au plus. Seule une petite copie est conservée, sans le lieu de la prise de vue.`)}</p>
    :<p className={s.note}>{staffId?t("You cannot change this photo.","Vous ne pouvez pas changer cette photo."):t("Human Resources add the photos in this hospital.","Dans cet hôpital, les Ressources humaines ajoutent les photos.")}</p>}
   {(view.mayChange||waiting&&view.mayDecide)&&<div className={s.actions}>
    {waiting&&view.mayDecide&&<><button type="button" className="button-primary" disabled={busy} onClick={()=>decide(true)}><Check aria-hidden="true"/>{t("Confirm the photo","Confirmer la photo")}</button>
     <button type="button" className="button-secondary" disabled={busy} aria-expanded={why!==null} onClick={()=>setWhy(why===null?"":null)}><X aria-hidden="true"/>{t("Refuse the photo","Refuser la photo")}</button></>}
    {view.mayChange&&<><input ref={file} type="file" hidden accept="image/jpeg,image/png" aria-label={t("Photo file","Fichier de la photo")} onChange={e=>{const f=e.target.files?.[0];e.target.value="";void choose(f);}}/>
     <button type="button" className="button-secondary" disabled={busy} onClick={()=>file.current?.click()}><Camera aria-hidden="true"/>{busy?t("Saving…","Enregistrement…"):picture||waiting?t("Replace photo","Remplacer la photo"):t("Add photo","Ajouter une photo")}</button>
     {(picture||waiting)&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>setRemoving(true)}><Trash2 aria-hidden="true"/>{t("Remove photo","Retirer la photo")}</button>}</>}
   </div>}
   {why!==null&&waiting&&<div className={s.actions}><Field label={t("Why is it refused?","Pourquoi est-elle refusée ?")} lang={lang} required><input value={why} maxLength={300} onChange={e=>setWhy(e.target.value)}/></Field>
    <button type="button" className="button-primary" disabled={busy||why.trim().length<3} onClick={()=>decide(false,why)}><X aria-hidden="true"/>{t("Send the refusal","Envoyer le refus")}</button></div>}
   {said&&<p role={said.bad?"alert":"status"}>{said.text}</p>}
  </div>
  <ConfirmDialog open={removing} lang={lang} busy={busy} title={t("Remove the photo?","Retirer la photo ?")}
   message={t("The picture is erased and the initials are shown again. Who removed it and when is kept.","L’image est effacée et les initiales reviennent. On garde qui l’a retirée et quand.")}
   confirmLabel={t("Remove photo","Retirer la photo")} cancelLabel={t("Cancel","Annuler")} onCancel={()=>setRemoving(false)} onConfirm={()=>void act(base+"/remove",{},t("Photo removed.","Photo retirée."))}/>
 </div>;
}

/** Human Resources: the photos people added that wait for a confirmation. Nothing is shown when none waits. */
export function StaffPhotosWaiting({lang,hrefOf}:{lang:Lang;hrefOf:(staffId:string)=>string}){
 const fr=lang==="fr";
 const [items,setItems]=useState<WaitingPhoto[]>([]);
 useEffect(()=>{const c=new AbortController();void call<{items:WaitingPhoto[]}>("GET","staff-photos/waiting",{signal:c.signal}).then(r=>{if(!c.signal.aborted&&r.ok)setItems(r.data.items??[]);});return()=>c.abort();},[]);
 if(!items.length)return null;
 return <section className="cx-card" aria-label={fr?"Photos à confirmer":"Photos to confirm"}><h2>{fr?`Photos à confirmer (${items.length})`:`Photos to confirm (${items.length})`}</h2>
  {items.map(x=><div key={x.id} className={s.waiting}>{isPicture(x.dataUrl)&&<img className={s.small} src={x.dataUrl} alt=""/>}<b className={s.name}>{x.name}</b>
   <a className="button-secondary" href={hrefOf(x.staffId)}><Camera aria-hidden="true"/>{fr?"Voir et décider":"See and decide"}</a></div>)}</section>;
}
