/** Addresses of the screens of drawing 21. Plain words; availability and the waiting list live with scheduling. */
import {SPEC_21} from "./spec-21";
const R="/workforce/records/",S="/workforce/scheduling/";
export const ROUTES_21:Record<string,string>={
 home:"/workforce/records",reports:R+"reports",notices:R+"notifications",help:R+"help",settings:R+"settings",
 duplicates:R+"possible-duplicate-patients",merges:R+"merge-approval-and-history",workbench:R+"document-workbench",signing:R+"signature-and-amendment",archive:R+"document-archive-and-print",
 allergyfix:R+"allergy-status-correction",medreassess:R+"medication-reassessment",obsverify:R+"observations-to-verify",obsfix:R+"observation-correction",medfix:R+"administration-correction",
 availability:S+"doctor-and-room-availability",waitlist:S+"waiting-list-and-moves",transfers:R+"stock-transfer-between-stores",returns:R+"return-to-store-or-supplier",
};
export const SLUGS_21:Record<string,string>=Object.fromEntries(Object.entries(ROUTES_21).map(([id,path])=>[path.slice(path.lastIndexOf("/")+1),id]));
SLUGS_21["records"]="home";
SLUGS_21["notifications"]="notices";
export const MENUS_21=SPEC_21.people.map(p=>({role:p.id,en:p.en,fr:p.fr,items:["home",...p.menu,"reports",...(SPEC_21.setters.includes(p.id)?["settings"]:[]),"notices","help"].map(id=>({id,href:ROUTES_21[id]}))}));export const inGroup_21=(prefix:string,slug:string)=>{const id=SLUGS_21[slug];return !!id&&(ROUTES_21[id]??"").startsWith(prefix)&&(ROUTES_21[id]??"").endsWith("/"+slug);};
