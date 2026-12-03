/** What the bed board says about the age of its own figures and about the bed status feed behind other views. An absent or malformed state is UNKNOWN, never current. */
export type BedProjection={state:string;worker?:string;pendingChanges:number|null;lagSeconds:number|null;lastAppliedAt:string|null};
export type ProjectionState="CURRENT"|"CATCHING_UP"|"STALE"|"NOT_RUNNING"|"UNKNOWN";
const STATES=["CURRENT","CATCHING_UP","STALE","NOT_RUNNING","UNKNOWN"];
/** Board figures older than this are no longer presented as the present situation. */
export const READ_LIMIT_MS=120_000;
/** The screen passes showTime (facility zone and format); the browser clock is only the fallback for callers that pass none. */
export type TimeFormat=(at:Date)=>string;
const time=(at:string|null|undefined,lang:"en"|"fr",format?:TimeFormat)=>{const d=new Date(at??"");return Number.isNaN(d.getTime())?null:format?format(d):d.toLocaleString(lang==="fr"?"fr-FR":"en-GB",{dateStyle:"short",timeStyle:"medium"});};
const text={
 en:{CURRENT:"Bed status feed: up to date.",CATCHING_UP:"Bed status feed: applying recent changes.",
  STALE:"The bed status feed is behind. Views that use it may show old occupancy; check beds on this board.",
  NOT_RUNNING:"The bed status feed is not running. Views that use it may show old occupancy; check beds on this board.",
  UNKNOWN:"The bed status feed cannot be checked. Views that use it may show old occupancy; check beds on this board.",
  waiting:(n:number,m:number)=>` Changes waiting: ${n}. Oldest: ${m} min.`,applied:(t:string)=>` Last change applied: ${t}.`,
  read:(t:string)=>`Counts and occupants were read from the live placement records at ${t}.`,
  old:(t:string)=>`These counts and occupants were read at ${t} and may have changed. Refresh before you act.`,noTime:"The time of these figures is unknown. Refresh before you act."},
 fr:{CURRENT:"Flux d'état des lits : à jour.",CATCHING_UP:"Flux d'état des lits : application des changements récents.",
  STALE:"Le flux d'état des lits est en retard. Les vues qui l'utilisent peuvent afficher une ancienne occupation ; vérifiez les lits sur ce tableau.",
  NOT_RUNNING:"Le flux d'état des lits ne fonctionne pas. Les vues qui l'utilisent peuvent afficher une ancienne occupation ; vérifiez les lits sur ce tableau.",
  UNKNOWN:"Le flux d'état des lits ne peut pas être vérifié. Les vues qui l'utilisent peuvent afficher une ancienne occupation ; vérifiez les lits sur ce tableau.",
  waiting:(n:number,m:number)=>` Changements en attente : ${n}. Le plus ancien : ${m} min.`,applied:(t:string)=>` Dernier changement appliqué : ${t}.`,
  read:(t:string)=>`Les chiffres et les occupants ont été lus dans les enregistrements de placement en direct à ${t}.`,
  old:(t:string)=>`Ces chiffres et occupants ont été lus à ${t} et ont pu changer. Actualisez avant d'agir.`,noTime:"L'heure de ces chiffres est inconnue. Actualisez avant d'agir."}
};
export function projectionNotice(p:BedProjection|null|undefined,lang:"en"|"fr",format?:TimeFormat):{state:ProjectionState;warn:boolean;message:string}{
 const state=(p&&STATES.includes(p.state)?p.state:"UNKNOWN") as ProjectionState,t=text[lang],warn=state!=="CURRENT"&&state!=="CATCHING_UP";
 let message=t[state];
 if(warn&&p&&typeof p.pendingChanges==="number"&&p.pendingChanges>0)message+=t.waiting(p.pendingChanges,Math.floor((p.lagSeconds??0)/60));
 const applied=warn?time(p?.lastAppliedAt,lang,format):null;
 return {state,warn,message:applied?message+t.applied(applied):message};
}
/** readAt is the browser's own time of the read, so a wrong workstation clock cannot hide the age; asOf is the server time shown to staff. */
export function readNotice(asOf:string|null|undefined,readAt:number,nowMs:number,lang:"en"|"fr",format?:TimeFormat):{old:boolean;message:string}{
 const t=text[lang],shown=time(asOf,lang,format);
 if(!shown)return {old:true,message:t.noTime};
 const old=nowMs-readAt>READ_LIMIT_MS;
 return {old,message:old?t.old(shown):t.read(shown)};
}
