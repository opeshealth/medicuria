"use client";
/** "Saved" and "refused" messages in one form for every page, also for screen readers. */
import {useEffect,useMemo,useState} from "react";
import {X} from "lucide-react";
import {createNotice,type NoticeControl,type NoticeState} from "../../lib/saved-notice.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "./saved-notice.module.css";

export type Notice=NoticeState&Pick<NoticeControl,"say"|"fail"|"clear">;
/** The message of one page: say() for a success, fail() for a refusal. The three functions never change between renders. */
export function useSavedNotice():Notice{
 const [state,setState]=useState<NoticeState>({text:"",error:false});
 const control=useMemo(()=>createNotice(setState),[]);
 useEffect(()=>()=>control.stop(),[control]);
 return useMemo(()=>({...state,say:control.say,fail:control.fail,clear:control.clear}),[state,control]);
}

/**
 * Draws the message in the page's own toast style (className or id) with a Close button. The two live regions stay in the page while
 * empty, so a screen reader announces each new message: a success politely, a failure at once.
 */
export function SavedNotice({notice,className,id,textId,lang,data}:{notice:Pick<Notice,"text"|"error"|"clear">;className?:string;id?:string;/** Id of the words, for the aria-describedby of the field they are about. */textId?:string;/** Language of the words, when it is not the page's. */lang?:string;data?:Record<`data-${string}`,string>}){
 const [shell]=useShellLanguage();
 const box=notice.text?<div id={id} className={className} style={id?{display:"block",zIndex:"var(--layer-toast)"}:undefined} {...data}><span className={styles.row}><span id={textId} lang={lang}>{notice.text}</span>
  <button type="button" className={styles.close} aria-label={shell==="fr"?"Fermer le message":"Close message"} onClick={notice.clear}><X aria-hidden="true"/></button></span></div>:null;
 return <><div role="status" aria-live="polite" className={styles.region}>{notice.error?null:box}</div><div role="alert" className={styles.region}>{notice.error?box:null}</div></>;
}
