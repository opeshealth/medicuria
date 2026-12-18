/**
 * Mortuary registers (drawing 16) joined to the mortuary service (operations proxy M27). The service holds cases (decedent, state, storage,
 * custody); every step it offers is signed by independently issued evidence (identity, storage safety, custody acceptance, release authority,
 * recipient, handover receipt) that the drawn checkbox forms do not carry. So the lists are connected and the steps stay on the working screen.
 */
import {b,day,getRows,short,str,upper} from "./connect-util";
import type {Bi,Connector,Connectors,RegRow} from "./types";

const CASES="/api/operations/proxy/M27/cases?limit=100";
const WHY:Bi=b("every mortuary step is signed by independently issued evidence (a reference, its authority and validity) and by a second staff member on shift; the drawn form carries neither. Use the working screen.",
 "chaque étape de la morgue est signée par une preuve délivrée de façon indépendante (référence, autorité, validité) et par un second agent en service ; le formulaire dessiné ne porte ni l’une ni l’autre. Utilisez l’écran de travail.");
const caseRow=(c:Record<string,unknown>,st:string,v:Record<string,string>):RegRow=>({id:short(c.caseId),key:str(c.caseId),st,version:Number(c.version)||undefined,raw:c,patientRef:str(c.decedentRef)||undefined,at:str(c.receivedAt)||null,v,log:[]});
const read=(only:string[]|null,st:(s:string)=>string,v:(c:Record<string,unknown>,s:string)=>Record<string,string>)=>()=>getRows(CASES,rows=>
 rows.filter(c=>!only||only.includes(upper(c.state))).map(c=>caseRow(c,st(upper(c.state)),v(c,upper(c.state)))));
const IDENT=["IDENTIFIED","STORED","RELEASE_REVIEWED","RELEASE_AUTHORIZED","RELEASED"];
const base="/workforce/mortuary/";
const common={reasonAct:WHY,reasonCreate:WHY};

export const MORTUARY:Connectors={
 register:{...common,classic:base+"mortuary-register?classic=1",
  read:read(null,s=>s==="RECEIVED"?"PROGRESS":s==="RELEASED"?"DONE":"OK",(c,s)=>({f0:"",f1:short(c.caseId),f2:day(c.receivedAt),f3:str(c.currentStorage),f4:IDENT.includes(s)?"Identified":"Unidentified"}))},
 mintake:{...common,classic:base+"mortuary-intake?classic=1",
  reasonCreate:b("an intake is the receipt of a registered decedent with issued intake evidence; the drawn form carries free text instead.","une admission est la réception d’un défunt enregistré avec ses preuves d’admission délivrées ; le formulaire dessiné porte du texte libre."),
  read:read(null,()=>"DONE",(c)=>({f0:"",f1:"",f2:str(c.originatingUnitRef),f3:"",f4:"",f5:"",f6:day(c.receivedAt)}))},
 storage:{...common,classic:base+"storage-and-custody-transfer?classic=1",
  read:read(["IDENTIFIED","STORED"],s=>s==="IDENTIFIED"?"PENDING":"DONE",(c)=>({f0:"",f1:"",f2:str(c.currentStorage),f3:str(c.belongingsSealRef),f4:""}))},
 release:{...common,classic:base+"decedent-release-review?classic=1",
  read:read(["RELEASE_REVIEWED","RELEASE_AUTHORIZED"],s=>s==="RELEASE_REVIEWED"?"PROGRESS":"OK",()=>({f0:"",f1:"",f2:"",f3:"",f4:"",f5:"",f6:""}))},
 handover:{...common,classic:base+"decedent-handover-record?classic=1",
  read:read(["RELEASE_AUTHORIZED","RELEASED"],s=>s==="RELEASED"?"DONE":"NEW",()=>({f0:"",f1:"",f2:"",f3:"",f4:"",f5:""}))},
};
