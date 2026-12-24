"use client";
/** The person's own per-type delivery choices (M37 notification-preferences), one checkbox per ordinary type, saved at once. Urgent and critical are never listed: they are always on. */
import {serverMessage} from "../../lib/clinical/server-message";
import {m37TypeLabel,useM37Prefs} from "../../lib/m37-client";

/** The person's own notification choices. A failed read says so; it is never shown as "switched off". */
export function M37PrefToggles({lang}:{lang:"en"|"fr"}){
 const p=useM37Prefs();
 const fr=lang==="fr";
 if(p.phase==="loading")return <p role="status">{fr?"Lecture de vos choix de notifications.":"Reading your notification choices."}</p>;
 if(p.phase==="denied")return <p role="alert">{fr?"Vous n’avez pas accès à vos choix de notifications.":"You do not have access to your notification choices."}</p>;
 if(p.phase!=="ready"||!p.prefs)return <p role="alert">{fr?"Vos choix de notifications n’ont pas pu être lus. Cela ne signifie pas qu’ils sont désactivés.":"Your notification choices could not be read. This does not mean they are off."}</p>;
 return <>
  <ul data-m37-prefs="" style={{listStyle:"none",margin:0,padding:0,display:"grid",gap:8}}>
   {p.prefs.map(x=>{const label=m37TypeLabel(x.type,lang);return <li key={x.type}><label style={{display:"flex",alignItems:"center",gap:8,minHeight:44}}>
    <input type="checkbox" checked={x.enabled} disabled={p.saving} onChange={e=>void p.set(x.type,e.target.checked)}/><span>{label}</span></label></li>;})}
  </ul>
  {p.error&&<p role="alert">{(fr?"Votre choix n’a pas pu être enregistré : ":"Your choice could not be saved: ")+serverMessage(p.error,lang)}</p>}
 </>;
}
export default M37PrefToggles;
