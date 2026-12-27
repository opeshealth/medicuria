"use client";
/** Above the printing choices: the test page, which shows them on a real sheet, and the way to what is printed but kept in another section (logo, footer words,
 * paper of the billing documents). The choices themselves are registered settings (registers/facility-settings.d/printing.json). */
import {useState} from "react";
import {ArrowRight,Printer} from "lucide-react";
import {PrintPreview} from "../../print/PrintPreview";
import {PRINT_KEYS,printSettingsOf,type PrintSettings} from "../../print/print-settings";
import {testPage} from "../../print/print-test-page";
import type {PrintDoc} from "../../print/print-doc";
import type {Locale} from "../text";
import {PaperColours} from "./PaperColours";
import {styles,words} from "./parts";

const KEYS=Object.values(PRINT_KEYS).map(([key])=>key);
/** The choices as they are saved now, read when the button is pressed: a change made a moment ago is on the test page. */
async function savedChoices():Promise<PrintSettings|undefined>{
 try{
  const r=await fetch("/api/operations/proxy/M31/facility-settings",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  if(!r.ok)return undefined;
  const list=((await r.json()) as {settings?:{key:string;value:unknown;default?:unknown}[]}).settings??[];
  return printSettingsOf(Object.fromEntries(list.filter(x=>KEYS.includes(x.key)).map(x=>[x.key,x.value??x.default])));
 }catch{return undefined;}
}
export function Printing({locale,go}:{locale:Locale;go:(section:string,area?:string)=>void}){
 const tr=words(locale);
 const [open,setOpen]=useState<{doc:PrintDoc;settings?:PrintSettings}|null>(null),[busy,setBusy]=useState(false);
 const test=async()=>{setBusy(true);const settings=await savedChoices();setBusy(false);setOpen({doc:testPage(),settings});};
 const links:[string,string,string,string][]=[
  ["documents","areaPrints",tr("Logo, seal, address and confidentiality line","Logo, sceau, adresse et ligne de confidentialité"),tr("The seal can also stand faintly behind the page.","Le sceau peut aussi apparaître en filigrane derrière la page.")],
  ["documents","M31",tr("Words at the foot of the page, and templates","Mots au bas de la page, et modèles"),tr("One line in English and one in French.","Une ligne en anglais et une en français.")],
  ["billing","M19",tr("Billing papers on A5 or on the receipt roll","Papiers de facturation en A5 ou sur le rouleau de reçus"),tr("Choose them one by one, with their print templates.","Choisissez-les un par un, avec leurs modèles d’impression.")]];
 return <><section className={styles.card} aria-label={tr("Printing","Impression")}>
  <div className={styles.printHead}><h3><Printer aria-hidden="true"/>{tr("One look for every printed paper","Un seul aspect pour tous les papiers imprimés")}</h3>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void test()}><Printer aria-hidden="true"/>{tr("Print a test page","Imprimer une page de test")}</button></div>
  <p>{tr("The choices below count for letters, results, reports, lists and receipts. The test page shows them as they are saved now.","Les choix ci-dessous comptent pour les lettres, résultats, rapports, listes et reçus. La page de test les montre tels qu’ils sont enregistrés.")}</p>
  <ul className={styles.printLinks}>{links.map(([section,area,name,note])=><li key={area}><span><b>{name}</b><small>{note}</small></span>
   <button type="button" className="button-secondary" aria-label={tr("Open","Ouvrir")+": "+name} onClick={()=>go(section,area)}><ArrowRight aria-hidden="true"/>{tr("Open","Ouvrir")}</button></li>)}</ul>
  <PrintPreview doc={open?.doc??null} settings={open?.settings} lang={locale} onClose={()=>setOpen(null)}/>
 </section><PaperColours locale={locale}/></>;
}
