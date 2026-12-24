"use client";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {m37When,useM37Inbox} from "../../lib/m37-client";
import {notificationHref} from "../../lib/notification-links";
/**
 * The urgent (CRITICAL) messages of the signed-in person's own inbox on their home page, newest first, with the one CriticalAlert component.
 * Nothing is shown when there is none. A list that could not be read is said, because silence would look like "no alert".
 * One that was only read stays here until it is acknowledged. Opening leads to that very message, where it is read, acknowledged, and its own page opened.
 * That never closes the clinical follow-up. `href` is the whole list, for the alerts that do not fit here.
 */
export function HomeUrgentAlerts({lang,href}:{lang:"en"|"fr";href:string}){
 const inbox=useM37Inbox(),fr=lang==="fr";
 const urgent=inbox.items.filter(x=>x.critical&&!x.acked);
 if(inbox.phase==="failed")return <p role="status">{fr?"Les alertes urgentes n’ont pas pu être lues. Ouvrez Notifications.":"The urgent alerts could not be read. Open Notifications."}</p>;
 if(!urgent.length)return null;
 const more=urgent.length-3,open=fr?"Ouvrir":"Open";
 return <CriticalAlerts label={fr?"Alertes urgentes":"Urgent alerts"}>
  {urgent.slice(0,3).map(x=><CriticalAlert key={x.id} id={x.id} title={own(x.title,fr)} detail={m37When(x.at)} href={notificationHref(x.id)} actionLabel={open}/>)}
  {more>0&&<CriticalAlert id="more" title={fr?`${more} autre(s) alerte(s) urgente(s)`:`${more} more urgent alert(s)`} href={href} actionLabel={open}/>}
 </CriticalAlerts>;
}
/** Service titles carry both languages as "English / Français": the reader sees their own. Any other title is shown whole, also one with two numbers ("5 / 10"). */
export function own(title:string,fr:boolean):string{const p=title.split(" / ");return p.length===2&&!(/\d$/.test(p[0])&&/^\d/.test(p[1]))?p[fr?1:0]:title;}
