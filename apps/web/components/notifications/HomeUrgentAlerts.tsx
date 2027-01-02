"use client";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {ownWords} from "../../lib/app-shell/notice-words";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {m37When,useM37Inbox} from "../../lib/m37-client";
import {notificationHref} from "../../lib/notification-links";
/**
 * The urgent (CRITICAL) messages of the signed-in person's own inbox on their home page, newest first, with the one CriticalAlert component.
 * Nothing is shown when there is none. A list that could not be read is said, because silence would look like "no alert".
 * One that was only read stays here until it is acknowledged. Opening leads to that very message, where it is read, acknowledged, and its own page opened.
 * That never closes the clinical follow-up. `href` is the whole list, for the alerts that do not fit here.
 */
export function HomeUrgentAlerts({lang,href,shownElsewhere}:{lang:"en"|"fr";href:string;/** Messages whose matter this home already shows in its own alert. */shownElsewhere?:(ref:string|null)=>boolean}){
 const inbox=useM37Inbox(),fr=lang==="fr";
 // Read again on the common beat of the page: a new alert appears by itself, and a failed read goes away when the service answers.
 useAutoRefresh(inbox.reload,inbox.phase!=="denied");
 const urgent=inbox.items.filter(x=>x.critical&&!x.acked&&!shownElsewhere?.(x.ref??null));
 if(inbox.phase==="failed")return <p role="status">{fr?"Les alertes urgentes n’ont pas pu être lues. Ouvrez Notifications.":"The urgent alerts could not be read. Open Notifications."}</p>;
 if(!urgent.length)return null;
 const more=urgent.length-3,open=fr?"Ouvrir":"Open";
 return <CriticalAlerts label={fr?"Alertes urgentes":"Urgent alerts"}>
  {urgent.slice(0,3).map(x=><CriticalAlert key={x.id} id={x.id} title={own(x.title,fr,x.ref)} detail={m37When(x.at)} href={notificationHref(x.id)} actionLabel={open}/>)}
  {more>0&&<CriticalAlert id="more" title={fr?`${more} autre(s) alerte(s) urgente(s)`:`${more} more urgent alert(s)`} href={href} actionLabel={open}/>}
 </CriticalAlerts>;
}
/** Service texts carry both languages as "English / Français": the reader sees their own (lib/app-shell/notice-words.ts). */
export const own=(title:string,fr:boolean,templateRef?:string|null):string=>ownWords(title,fr?"fr":"en",templateRef);
