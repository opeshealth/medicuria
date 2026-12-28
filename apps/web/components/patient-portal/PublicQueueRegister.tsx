"use client";
/** Reports and Notifications of the public screens (drawing 20, kiosk role), from the live waiting-room board of one consultation
 * point (M03 calling, GET /api/clinical/triage/queue-calls/display/{point}, read with the signed-in display account). Numbers and
 * doors only, never names. Reports: the board by state, with a printed copy. Notifications: the numbers being called now. */
import {useEffect,useState} from "react";
import {readDisplay} from "../../lib/queue-calls/queue-call-text.mjs";
import {printRegister} from "../print/print-register";
import {Card,Empty,Kpis,NotConnected} from "./portal-kit";

type Called={callId:string;queueNumber:number;door:string|null;outcome:string;calledAt:string};
type Board={called:Called[];waiting:number[];waitingWithoutNumber:number};
const T={
 en:{pick:"Open this page with ?point=<consultation point> from the waiting-room display link.",signin:"Sign in with the display account to read this queue.",
  failed:"The queue could not be read.",called:"Being called",waiting:"Waiting with a number",unnumbered:"Waiting without a number",print:"Print",board:"Waiting room",now:"Now",
  number:"Number",door:"Door",noDoor:"Door not set",none:"Nobody is being called right now.",loading:"Loading…"},
 fr:{pick:"Ouvrez cette page avec ?point=<point de consultation> depuis le lien de l’écran d’attente.",signin:"Connectez-vous avec le compte d’affichage pour lire cette file.",
  failed:"La file n’a pas pu être lue.",called:"Appelés",waiting:"En attente avec numéro",unnumbered:"En attente sans numéro",print:"Imprimer",board:"Salle d’attente",now:"En ce moment",
  number:"Numéro",door:"Porte",noDoor:"Porte non définie",none:"Personne n’est appelé pour le moment.",loading:"Chargement…"}
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Public queue figures or notices of one waiting point, read again every 15 seconds. It shows ticket numbers and counts, never a name. */
export function PublicQueueRegister({lang,point,mode}:{lang:"en"|"fr";point:string|null;mode:"reports"|"notices"}){
 const t=T[lang];
 const [state,setState]=useState<"loading"|"ready"|"signin"|"failed">("loading");const [b,setB]=useState<Board|null>(null);
 const ok=!!point&&UUID.test(point);
 useEffect(()=>{if(!ok)return;let live=true;
  const read=async()=>{try{const r=await fetch("/api/clinical/triage/queue-calls/display/"+point,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(!live)return;if(r.status===401){setState("signin");return;}
   const v=r.status===200?readDisplay(await r.json()) as Board|null:null;if(!live)return;
   if(v){setB(v);setState("ready");}else setState("failed");}catch{if(live)setState("failed");}};
  void read();const id=setInterval(()=>void read(),15000);return()=>{live=false;clearInterval(id);};},[ok,point]);
 if(!ok)return <NotConnected title={t.failed}>{t.pick}</NotConnected>;
 if(state==="signin")return <NotConnected title={t.failed}>{t.signin}</NotConnected>;
 if(state==="failed")return <NotConnected title={t.failed}>{t.failed}</NotConnected>;
 if(!b)return <p role="status">{t.loading}</p>;
 if(mode==="reports")return <>
  <Kpis label={t.called} items={[{key:"c",label:t.called,value:String(b.called.length),icon:"bell"},{key:"w",label:t.waiting,value:String(b.waiting.length),icon:"users"},
   {key:"u",label:t.unnumbered,value:String(b.waitingWithoutNumber),icon:"users"}]}/>
  <div className="cx-card"><div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>printRegister({title:t.board,sections:[{heading:t.now,rows:[[t.called,String(b.called.length)],[t.waiting,String(b.waiting.length)],[t.unnumbered,String(b.waitingWithoutNumber)]]}],
   table:{columns:[t.number,t.door],rows:b.called.map(c=>[String(c.queueNumber),c.door||t.noDoor])}},lang)}>{t.print}</button></div></div></>;
 return <Card title={t.called}>{b.called.length===0?<Empty icon="bell">{t.none}</Empty>:
  <table className="list-rows" aria-label={t.called}><thead><tr><th scope="col">{t.number}</th><th scope="col">{t.door}</th></tr></thead>
   <tbody>{b.called.map(c=><tr key={c.callId}><td data-primary data-time>{c.queueNumber}</td><td>{c.door||t.noDoor}</td></tr>)}</tbody></table>}</Card>;
}
