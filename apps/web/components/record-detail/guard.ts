import {notFound,redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {RECORD_PAGES,validRecordId,type RecordKind} from "./detail-routes.mjs";

/**
 * Server check before a record page renders: a malformed reference is "not found" (nothing is read), and a role that cannot open
 * the owning work area, or a work area switched off, goes back to the person's own workspace with the plain refusal notice (L-05), as the list screens do.
 * The service still decides per record; this only avoids rendering a page the session cannot use.
 */
export async function guardRecordPage(kind:RecordKind,id:string):Promise<string>{
 if(!validRecordId(id))notFound();
 const page=RECORD_PAGES[kind],statuses=(await loadShellState()).statuses;
 // A record several work areas open (a medicine) renders when any one of them is open to the person.
 const modules=page.modules??[page.module];
 if(modules.every(m=>statuses[m]==="role"||statuses[m]==="off"))redirect("/workforce?refused=1");
 return id.toLowerCase();
}

/** The browser tab title: the same words as the page's h1. */
export async function recordTitle(title:{en:string;fr:string}){
 const lang=await requestLanguage();
 return {title:title[lang==="fr"?"fr":"en"]+" · Medicuria"};
}
