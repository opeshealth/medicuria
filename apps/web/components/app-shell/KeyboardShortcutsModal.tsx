"use client";
/** List of the keyboard shortcuts. */
import {useEffect,useId,useRef} from "react";
import {Keyboard,X} from "lucide-react";
import styles from "./app-shell.module.css";

const SHORTCUTS={
 en:{
  title:"Keyboard shortcuts",
  subtitle:"Quick navigation keys active across all workforce screens.",
  close:"Close shortcuts",
  rows:[
   {keys:"Ctrl + K / ⌘ + K",desc:"Open patient & screen quick search"},
   {keys:"?",desc:"Open this keyboard shortcuts guide"},
   {keys:"Alt + H",desc:"Return to My Workspace / role home"},
   {keys:"Alt + N",desc:"Open Notifications inbox (when authorized)"},
   {keys:"← / →",desc:"Move between dashboard tabs and section tabs"},
   {keys:"Esc",desc:"Close active modal, menu, or search overlay"},
  ],
 },
 fr:{
  title:"Raccourcis clavier",
  subtitle:"Touches de navigation rapide actives dans tous les espaces du personnel.",
  close:"Fermer les raccourcis",
  rows:[
   {keys:"Ctrl + K / ⌘ + K",desc:"Ouvrir la recherche rapide patient & écran"},
   {keys:"?",desc:"Afficher ce guide des raccourcis clavier"},
   {keys:"Alt + H",desc:"Revenir à Mon travail / espace de rôle"},
   {keys:"Alt + N",desc:"Ouvrir les notifications (si autorisé)"},
   {keys:"← / →",desc:"Changer d’onglet dans les tableaux de bord"},
   {keys:"Échap",desc:"Fermer la fenêtre, le menu ou la recherche en cours"},
  ],
 },
} as const;

export function KeyboardShortcutsModal({
 open,
 onClose,
 lang,
}:{
 open:boolean;
 onClose:()=>void;
 lang:"en"|"fr";
}){
 const t=SHORTCUTS[lang];
 const dialogRef=useRef<HTMLDialogElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);
 const titleId=useId();

 useEffect(()=>{
  const el=dialogRef.current;
  if(!el)return;
  if(open&&!el.open){
   el.showModal();
   setTimeout(()=>closeRef.current?.focus(),0);
  }else if(!open&&el.open){
   el.close();
  }
 },[open]);

 return <dialog ref={dialogRef} className={styles.searchDialog} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===dialogRef.current)onClose();}}>
  <div className={styles.searchDialogHeader}>
   <Keyboard size={20} aria-hidden="true"/>
   <h2 id={titleId} className={styles.shortcutsTitle}>{t.title}</h2>
   <button ref={closeRef} type="button" className={styles.searchDialogClose} onClick={onClose} aria-label={t.close}><X size={20} aria-hidden="true"/></button>
  </div>
  <div className={styles.searchDialogBody}>
   <p className={styles.searchDialogMeta}>{t.subtitle}</p>
   <ul className={styles.shortcutsList}>
    {t.rows.map(r=><li key={r.keys}><span>{r.desc}</span><kbd>{r.keys}</kbd></li>)}
   </ul>
  </div>
 </dialog>;
}
