/** The list of backups on paper, for the control panel and for Check or restore. It carries no key, fingerprint or file address, only what a person reads on the page. */
import {showTime} from "../../lib/facility-profile";
import {call} from "../../lib/reliability/client";
import type {Failure,Page} from "../../lib/reliability/client";
import {enumLabel} from "../../lib/reliability/i18n";
import {printRegister} from "../print/print-register";
import {bytes} from "./ServerPanel";
import {partWord} from "./state-words";

type Row={id:string;kind:string;databaseRef:string;sizeBytes:number;status:string;finishedAt:string;expired:boolean;retentionUntil:string};
const SIZE=100,MOST=500;
/** Reads the newest backups of these choices (500 at most, and the paper says when there are more) and opens the print preview. Gives the failure when they could not be read. */
export async function printBackups(lang:"en"|"fr",{kind="",status=""}:{kind?:string;status?:string}={}):Promise<Failure|null>{
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en;
 const rows=new Map<string,Row>();let total=0;
 for(let page=0;page*SIZE<MOST;page++){
  const r=await call<Page<Row>>("GET","backups",{query:{kind,status,page,size:SIZE}});
  if(!r.ok)return r;
  total=r.data.total;for(const x of r.data.items)rows.set(x.id,x);
  if(!r.data.items.length||(page+1)*SIZE>=total)break;
 }
 const size=(n:number)=>lang==="fr"?bytes(n).replace(/B$/,"o"):bytes(n);
 printRegister({title:tr("Backups","Sauvegardes"),
  filters:[kind&&enumLabel(lang,"kind",kind),status&&enumLabel(lang,"bk",status),rows.size<total?tr(`The latest ${rows.size} of ${total} backups`,`Les ${rows.size} dernières sauvegardes sur ${total}`):""].filter(Boolean),
  table:{columns:[tr("When","Quand"),tr("What","Quoi"),tr("Kind","Type"),tr("Size","Taille"),tr("Checked","Vérifiée"),tr("Kept until","Conservée jusqu’au")],
   rows:[...rows.values()].map(x=>[showTime(x.finishedAt),partWord(lang,x.databaseRef.replace(/^target\//,"")),enumLabel(lang,"kind",x.kind),size(x.sizeBytes),enumLabel(lang,"bk",x.status),
    showTime(x.retentionUntil)+(x.expired?" ("+tr("past","dépassé")+")":"")])}},lang);
 return null;
}
