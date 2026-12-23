"use client";
/**
 * "Print list" and "Export" of the Test Catalog (owner, 22 December 2026: the laboratory prints or exports its tests with the letterhead, their ranges
 * or their prices), on the shared list output. Prices are offered only when billing gave them to this person, and ranges only when they could be read,
 * so a list never shows a dash where a value was refused.
 */
import {ListOutput} from "../print/ListOutput";
import {PrintListLink} from "../print-lists/PrintListLink";
import {listTable,type ListColumns,type Price,type Setting} from "../../lib/lab/test-list";
import {plainCode} from "./lab-text";
import {SidePanel} from "./drawn/SidePanel";
import {pages as css,f as flow} from "./lab-classes";

const T={
 en:{title:"Laboratory tests",ask:"Print or export the test list",which:"Which tests",all:"All active tests",shown:"Only the tests found on this page",ranges:"Normal ranges and critical limits",prices:"Prices",both:"Normal ranges, critical limits and prices",
  noPrices:"Prices are not offered: billing did not give them to your account.",noCrits:"Critical limits could not be read, so the list leaves them out.",noRanges:"Normal ranges could not be read. Close this panel and try again.",tests:"tests",filter:"Selection",file:"laboratory-tests",none:"No active test yet."},
 fr:{title:"Analyses du laboratoire",ask:"Imprimer ou exporter la liste des analyses",which:"Quelles analyses",all:"Toutes les analyses actives",shown:"Seulement les analyses trouvées sur cette page",ranges:"Valeurs normales et limites critiques",prices:"Prix",both:"Valeurs normales, limites critiques et prix",
  noPrices:"Les prix ne sont pas proposés : la facturation ne les a pas donnés à votre compte.",noCrits:"Les limites critiques n’ont pas pu être lues : la liste ne les donne pas.",noRanges:"Les valeurs normales n’ont pas pu être lues. Fermez ce panneau et réessayez.",tests:"analyses",filter:"Sélection",file:"analyses-laboratoire",none:"Aucune analyse active."},
};

export function LabTestListOutput({lang,all,shown,filter,refs,crits,prices,ready}:{lang:"en"|"fr";all:Setting[];/** The tests the search and the section leave. */shown:Setting[];/** The search and the section in words; empty when nothing is filtered. */filter:string;
 refs:Setting[]|null;crits:Setting[]|null;prices:Map<string,Price>|null;ready:(test:Setting)=>string}){
 const t=T[lang];
 const offered:ListColumns[]=[...(refs?["ranges" as const]:[]),...(prices?["prices" as const]:[]),...(refs&&prices?["both" as const]:[])];
 return <><PrintListLink list="lab-ranges" className={css.chip} label={["Tests and ranges","Analyses et valeurs"]}/><ListOutput lang={lang} title={t.title} ask={t.ask} which={t.which} noun={t.tests} fileName={t.file} documentKind="LAB_TEST_LIST" disabled={!all.length&&t.none}
  choices={[{key:"all",label:t.all,count:all.length},...(filter?[{key:"found",label:t.shown,count:shown.length,said:t.filter+": "+filter}]:[])]} first={filter?"found":"all"}
  columns={offered.map(c=>({key:c,label:t[c],title:c==="both"?"":t[c]}))} prefer="both" notes={[...(prices?[]:[t.noPrices]),...(crits?[]:[t.noCrits])]} problem={refs?undefined:t.noRanges}
  table={(choice,columns,file)=>listTable({tests:choice==="found"?shown:all,refs:refs??[],crits,prices,columns:columns as ListColumns,file,ready,lang,word:c=>plainCode(c,lang)})}
  look={{button:css.chip,primary:css.chipPrimary,input:css.input,hint:css.hint,error:css.err,acts:flow.acts}} panel={p=><SidePanel open {...p}/>}/></>;
}
