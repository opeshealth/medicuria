/**
 * Register: publications (Configuration changes). Prepare a change makes a draft; Approve checks it and puts it in force.
 */
import {screenPath} from "../../../app-shell/workforce-routes.mjs";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {facilityInstant} from "../../../facility-profile";
import {titleIn} from "../../../service-names";
import {dateOnly,plain,row,s,type Binding} from "./shared";
import {approve,badCode,codeFrom,draft,remember} from "./structure-steps";
import {itemsRead,itemState,type Item} from "./facility-reads";

const changeCode=(v:{what?:unknown;at?:unknown})=>"change-"+s(v.at)+"-"+codeFrom(v.what).slice(0,40);

/* Roll back opens the change on the page below, where it is withdrawn or the earlier version is put in force again. */
export const PUBLICATIONS:Binding={working:["rollback"],
 read:async()=>{const r=await itemsRead();return r.ok?{ok:true,items:r.items}:r;},
 map:(r,ctx)=>{const i=r as unknown as Item;const f=i.fields||{};const t=titleIn(plain(f.title),ctx.lang)||word(ctx.lang,i.recordType);
  remember(i.id,{status:i.status,recordType:i.recordType,version:i.version,key:s(f.serviceCode||f.locationRef),fields:f});
  return row(i.id,itemState(i.status),{what:t,impact:s(f.changeImpact),at:dateOnly(f.effectiveAt,ctx.lang),back:s(f.rollbackPlan)},{title:t,
   links:[{label:ctx.lang==="fr"?"Voir ce que ce changement touche":"See what a change touches",href:screenPath("M29-S04")}]});},
 why:["The administrator prepares the change; another person, normally the hospital director, approves it. Going back is done on the page that shows what a change touches.",
  "L’administrateur prépare le changement ; une autre personne, en principe le directeur de l’hôpital, l’approuve. Le retour arrière se fait sur la page qui montre ce qu’un changement touche."],
 create:{check:v=>badCode(changeCode(v)),run:async v=>{const at=facilityInstant(s(v.at),"00:00");if(!at)return {ok:false,code:"no_time_zone"};
  return draft("CONFIGURATION",{title:v.what,locationRef:changeCode(v),changeImpact:v.impact,effectiveAt:at,rollbackPlan:v.back,schemaVersion:"1"});}},
 acts:{ok:approve}
};
