"use client";
/** What a draft of the rules leaves out of the version in force, line by line: the writer reads it before creating the draft, the reviewer before deciding. */
import type {againstForce} from "../../lib/content/package-draft.mjs";
import {styles,useContent} from "./ui";

export type Compared=Awaited<ReturnType<typeof againstForce>>;
export function LeftOutList({found,todo}:{found:Compared;/** What the reader can do next. */todo?:string}){
 const {t}=useContent();
 if(!found)return null;
 if(found==="unread")return <div className={`${styles.banner} ${styles.bannerWarn}`} role="alert" data-left-out="unread">{t("pk.leftUnread")} {todo}</div>;
 const kind=(k:string)=>k==="UNIT"?t("pk.kindUnit"):k==="ROUTE"?t("pk.kindRoute"):k==="FREQUENCY"?t("pk.kindTime"):k;
 return <div className={`${styles.banner} ${styles.bannerWarn}`} role="alert" data-left-out=""><div style={{minWidth:0,overflowWrap:"anywhere"}}>
  <p><strong>{t("pk.left",{version:String(found.version)})}</strong> {todo}</p>
  <ul className={styles.list}>
   {found.rules.length>0&&<li>{t("pk.leftRules",{count:String(found.rules.length)})} {found.rules.join(", ")}</li>}
   {found.codes.length>0&&<li>{t("pk.leftCodes",{count:String(found.codes.length)})} {found.codes.map(c=>kind(c.kind)+" "+c.code).join(", ")}</li>}
   {found.groups.length>0&&<li>{t("pk.leftGroups",{count:String(found.groups.length)})} {found.groups.map(g=>g.whole?g.name:g.name+" ("+t("pk.leftWithout")+" "+g.routes.join(", ")+")").join(", ")}</li>}
  </ul></div></div>;
}
