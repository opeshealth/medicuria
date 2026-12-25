"use client";
/** Under the reason for freeing a bed: a move and a patient sent to another hospital are not a release. The medicines and the visit would go on. */
import Link from "next/link";
import {ArrowRightLeft} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {WardRecordLink} from "./WardRecordLink";

export function NotARelease({lang,patient,encounter,bed}:{lang:"en"|"fr";patient?:string|null;encounter?:string|null;bed:string}){
 const fr=lang==="fr";
 return <div className="cx-note" data-not-a-release="" style={{flexWrap:"wrap"}}>
  <span>{fr?"Le patient change de lit ? Utilisez le transfert. Il part dans un autre hôpital ? Notez « Transféré vers un autre hôpital » dans son dossier : ses médicaments s’arrêtent et sa visite se ferme.":"Is the patient moving to another bed? Use the transfer. Going to another hospital? Record “Sent to another hospital” in the patient’s record: the medicines stop and the visit closes."}</span>
  {/* On its own line: beside the text the button was squeezed in the narrow drawer and its words broke apart. */}
  <div className="cx-row" style={{flexBasis:"100%"}}><Link className="button-secondary b" href={screenPath("M04-S05")}><ArrowRightLeft aria-hidden="true"/>{fr?"Transférer vers un autre lit":"Transfer to another bed"}</Link>
   {patient&&<WardRecordLink patient={patient} encounter={encounter} bed={bed} lang={lang}/>}</div>
 </div>;
}
