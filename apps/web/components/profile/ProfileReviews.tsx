"use client";
/**
 * Changes that staff asked for in their own profile, for human resources to decide, through the staff service. Nobody decides about their own
 * request.
 */
import {Check,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {Panel,StateMessage} from "../dashboards/kit";
import {Field,FormError} from "../dashboards/kit/Form";
import {call} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {COPY,day,errorText,Facts,KIND_LABEL,LoadFailure} from "./profile-ui";
import type {Credential,Lang} from "./profile-ui";
import {useSubmit} from "./use-submit";
import styles from "./profile.module.css";

type Link={id:string;staffNumber:string;requestedAt:string;version:number;givenName:string|null;familyName:string|null;alreadyLinked:boolean|null;own:boolean};
type Pending=Credential&{staffNumber:string;givenName:string;familyName:string;own:boolean};
type Queue={links:Link[];credentials:Pending[];/** false: this person reads the queue and decides nothing in it (hospital director) */canDecide?:boolean};

const copy={en:{title:"Waiting for a second person",links:"Account link requests",linksNote:"Check in person that the requester holds the request code and is the staff member named.",
  credentials:"Entries to verify",code:"Request code",none:"Nothing is waiting.",unknown:"No staff record has this staff ID",taken:"This record is already linked",
  approve:"Approve",reject:"Reject",reason:"Reason (required to reject)",own:"Your own entry: another person must decide it."},
 fr:{title:"En attente d’une seconde personne",links:"Demandes d’association de compte",linksNote:"Vérifiez en personne que le demandeur détient le code de demande et qu’il est bien l’agent désigné.",
  credentials:"Entrées à vérifier",code:"Code de demande",none:"Rien en attente.",unknown:"Aucun dossier ne porte ce matricule",taken:"Ce dossier est déjà associé",
  approve:"Approuver",reject:"Refuser",reason:"Motif (obligatoire pour refuser)",own:"Votre propre entrée : une autre personne doit décider."}};

/** The checker's queue. Shown only to accounts the service lets read it; anyone else sees nothing here. */
export function ProfileReviews({lang}:{lang:Lang}){
 const t=copy[lang];
 // A job that may not decide these entries does not ask for them: the service would only refuse.
 const may=useMayRead("hrProfileReviews");
 const [state,setState]=useState<Result<Queue>|null>(null);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  if(!may)return;
  const control=new AbortController();
  void call<Queue>("GET","profile-reviews",{signal:control.signal}).then(r=>{if(control.signal.aborted)return;
   // A reply cut on the way is "could not be read": it must not take the employment page and its unsaved form down.
   setState(r.ok&&!(Array.isArray(r.data?.links)&&Array.isArray(r.data?.credentials))?{ok:false,kind:"unavailable",status:r.status,code:"hr_unavailable",details:[]}:r);});
  return()=>control.abort();
 },[tick,may]);
 if(!state)return null;
 if(!state.ok)return state.kind==="forbidden"||state.kind==="unauthorized"?null:<Panel title={t.title}><LoadFailure failure={state} lang={lang} onRetry={reload}/></Panel>;
 const {links,credentials}=state.data;
 return <Panel title={t.title}>
  {links.length===0&&credentials.length===0&&<StateMessage kind="empty" message={t.none}/>}
  {links.length>0&&<><h3>{t.links}</h3><p>{t.linksNote}</p><ul className={styles.list}>{links.map(l=><Decision key={l.id} lang={lang} path={"account-links/"+l.id+"/decision"} version={l.version} own={l.own} readOnly={state.data.canDecide===false}
    cannotApprove={!l.familyName||l.alreadyLinked===true} onDone={reload}>
    <strong>{l.familyName?l.givenName+" "+l.familyName:t.unknown} ({l.staffNumber})</strong>
    <p>{t.code}: {l.id.slice(0,8).toUpperCase()}{l.alreadyLinked?" · "+t.taken:""}</p>
   </Decision>)}</ul></>}
  {credentials.length>0&&<><h3>{t.credentials}</h3><ul className={styles.list}>{credentials.map(c=><Decision key={c.id} lang={lang} path={"credentials/"+c.id+"/decision"} version={c.version} own={c.own} readOnly={state.data.canDecide===false} onDone={reload}>
    <strong>{c.givenName} {c.familyName} ({c.staffNumber}) · {c.title}</strong>
    <Facts rows={[[COPY[lang].kind,KIND_LABEL[c.kind]?.[lang]],[COPY[lang].number,c.number],[COPY[lang].issuer,c.issuer],[COPY[lang].issuedOn,day(c.issuedOn)],[COPY[lang].expiresOn,day(c.expiresOn)],[COPY[lang].documentRef,c.documentRef]]}/>
   </Decision>)}</ul></>}
 </Panel>;
}

/** Approve or refuse one request with a note. A person's own request is shown without the buttons, because nobody decides for themselves. */
function Decision({lang,path,version,own,readOnly,cannotApprove,onDone,children}:{lang:Lang;path:string;version:number;own:boolean;readOnly?:boolean;cannotApprove?:boolean;onDone:()=>void;children:React.ReactNode}){
 const t=copy[lang];
 const [note,setNote]=useState("");
 const {busy,failure,send}=useSubmit();
 const decide=(approve:boolean)=>void send(path,{expectedVersion:version,approve,note:note.trim()||null},onDone);
 return <li className={styles.item}>{children}
  {readOnly?null:own?<p>{t.own}</p>:<>
   <Field label={t.reason} lang={lang}><input value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field>
   <div className={styles.actions}>
    <button type="button" className={styles.secondary} disabled={busy||cannotApprove} onClick={()=>decide(true)}><Check aria-hidden="true" className="icon-md"/>{t.approve}</button>
    <button type="button" className={styles.secondary} disabled={busy||!note.trim()} onClick={()=>decide(false)}><X aria-hidden="true" className="icon-md"/>{t.reject}</button>
   </div>
  </>}
  <FormError message={failure?errorText(failure,lang):null}/>
 </li>;
}
