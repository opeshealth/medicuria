/**
 * One page of the director's workspace (drawing 12). Announcements: the notices sent to the staff, who received and opened them, and their printout.
 */
import {Eye,Megaphone,Plus,Printer} from "lucide-react";
import {Btn,DocTable,Empty,Head,Kv,NcTable,Table} from "../../dashboards/dw/dw";
import {departmentName} from "../../../lib/service-names";
import {showTime} from "../../../lib/facility-profile";
import {ANNOUNCEMENT_GROUPS} from "../../../lib/announcement-groups";
import {Busy} from "../../statistics/ui";
import dirCss from "./director.module.css";
import {PAGE,type DRow,listOf,useRead} from "./shared";
import type {Director} from "./context";

/** The groups of the drawing: the words of an older announcement, and the choice while the service does not send the hospital's own list. */
const GROUPS=ANNOUNCEMENT_GROUPS;
/** What the service accepts. */
const TITLE_MAX=200,BODY_MAX=4000;

export function announcementsPage(w:Director){return <Announcements w={w}/>;}

function Announcements({w}:{w:Director}){
 const {tr,L,doc,personName,anns,dialog,openFor,gov,refusal,reread,F}=w;
 const read=useRead("/api/operations/proxy/governance/announcement-audiences",true,listOf);
 const groups=Array.isArray(read)?read:null;
 const audienceLabel=(c:unknown)=>{const code=String(c??""),own=groups?.find(g=>g.code===code),a=GROUPS[code];
  return own?String(own[L]??own.en):a?tr(a[0],a[1]):departmentName(code||"—",L)??"—";};
 /** The hospital's own list with how many people each group reaches now. A group that reaches nobody is said so before anybody writes. */
 const choices:[string,string][]=groups
  ?groups.map(g=>[String(g.code),audienceLabel(g.code)+" ("+(Number(g.people)===1?tr("1 person","1 personne"):String(g.people)+tr(" people"," personnes"))+")"])
  :Object.keys(GROUPS).map(code=>[code,audienceLabel(code)]);
 const write=()=>openFor({title:tr("New announcement","Nouvelle annonce"),submit:tr("Send","Envoyer"),
  run:v=>{
   if(v.title.trim().length<3||v.text.trim().length<3)return tr("Write a title and a message of at least 3 characters.","Écrivez un titre et un message d’au moins 3 caractères.");
   if(groups?.some(g=>g.code===v.to&&Number(g.people)===0))return refusal("audience_has_nobody");
   return gov("announcements",{title:v.title,body:v.text,audience:v.to}).then(e=>e?refusal(e):reread());},
  fields:[{...F("title",tr("Title","Titre"),"text",true),len:TITLE_MAX},{...F("text",tr("Message","Message"),"textarea",true),len:BODY_MAX},
   F("to",tr("To","À"),"select",true,choices)]});
 /** Who received it and who opened it. Null: it was made before announcements went to the inboxes. An older service sends neither, so nothing is said. */
 const reach=(x:DRow):string=>typeof x.recipients==="number"
  ?tr("Read ","Lu ")+String(x.readBy??0)+tr(" of "," sur ")+String(x.recipients)
  :x.recipients===null?tr("Not sent to inboxes","Non envoyée dans les boîtes"):"";
 const annCols=[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),""];
 /** Drawn printout "Staff notice" (NOTE DE SERVICE) of one announcement. */
 const notice=(x:DRow)=>doc(tr("Staff notice","Note de service"),
  <>
   <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
    rows={[[tr("To","À"),audienceLabel(x.audience)],[tr("Sent","Envoyée"),showTime(String(x.sentAt??""))],[tr("By","Par"),personName(x.sentBy)],
     [tr("Title","Titre"),String(x.title??"")]]}/>
   <p>{String(x.body??"")}</p></>);
 return <>
  <Head icon={Megaphone} title={PAGE.announce[L]} sub={tr("Messages to staff.","Messages au personnel.")}>
   <Btn primary icon={Plus} label={tr("New announcement","Nouvelle annonce")} onClick={write} disabled={read===null}/>
   {/* The list has no card head of its own: "Print list" stands in the page head, and prints through the one print preview (doc). */}
   <Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!Array.isArray(anns)||!anns.length}
    onClick={()=>Array.isArray(anns)&&doc(PAGE.announce[L],<DocTable head={[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),tr("By","Par"),tr("Received","Reçue")]}
     rows={anns.map(x=>[String(x.title??""),audienceLabel(x.audience),showTime(String(x.sentAt??"")),personName(x.sentBy),reach(x)||"—"])}/>)}/></Head>
  <div className="cx-card">{anns===null?<Busy/>:Array.isArray(anns)?(anns.length===0?<Empty>{tr("No announcement sent.","Aucune annonce envoyée.")}</Empty>
   :<Table cols={annCols}
    rows={anns.map(x=>({key:String(x.announcementId),
     cells:[<><b>{String(x.title??"")}</b><small>{String(x.body??"").slice(0,90)}</small></>,audienceLabel(x.audience),
      <span key="s">{showTime(String(x.sentAt??""))}{reach(x)&&<small>{reach(x)}</small>}</span>,
      <span key="o" className={dirCss.acts}>
       <Btn icon={Eye} label={tr("Open","Ouvrir")}
        onClick={()=>dialog(String(x.title??""),
         <Kv rows={[[tr("To","À"),audienceLabel(x.audience)],[tr("Sent","Envoyée"),showTime(String(x.sentAt??""))],[tr("By","Par"),personName(x.sentBy)],
          ...(reach(x)?[[tr("Received","Reçue"),reach(x)] as [string,string]]:[]),[tr("Message","Message"),String(x.body??"")]]}/>)}/>
       <Btn icon={Printer} label={tr("Print notice","Imprimer")} onClick={()=>notice(x)}/></span>]}))}/>)
   :<NcTable cols={annCols} why={tr("The announcements could not be read.","Les annonces n’ont pas pu être lues.")}/>}</div></>;
}
