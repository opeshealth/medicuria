"use client";
/** The allergies told at a scan that are not on the patient's allergy record, on every imaging page until a person closes them. */
import {useSyncExternalStore} from "react";
import {TriangleAlert,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {allergiesLeft,type AllergyLeft} from "../../lib/imaging/allergy-left";
import {recordNumber} from "../../lib/registry/patient-search";
import {samePersonReset,SESSION_RESET} from "../../lib/ui/forget-on-new-person";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {imagingCss as css} from "../drawn-work/DrawnWork";

export const allergyLeft=allergiesLeft(typeof window==="undefined"?undefined:window,SESSION_RESET,samePersonReset);
const NONE:readonly AllergyLeft[]=[];

export function AllergyLeftNotice(){
 const [lang]=useShellLanguage(),all=useSyncExternalStore(allergyLeft.watch,allergyLeft.read,()=>NONE);
 const names=usePatientIdentities(all.map(x=>x.patientId));
 return <>{all.map((left,i)=><div key={i} className={css.card} role="alert" data-allergy-todo=""><p>{(lang==="fr"?"PAS dans la liste des allergies de {p} : {a}. Le prescripteur n’est pas averti. Ajoutez-la au dossier d’allergies ou prévenez le médecin.":"NOT on the allergy list of {p}: {a}. The prescriber is not warned. Add it to the allergy record, or tell the doctor.").replace("{p}",()=>names[left.patientId]?.name??recordNumber(left.patientId)).replace("{a}",()=>left.what.join(", "))}</p>
  <div className={css.actions}><PatientTaskLink screen="M07-S02" patient={left.patientId} className="button-primary"><TriangleAlert aria-hidden="true"/>{lang==="fr"?"Ajouter au dossier d’allergies":"Add to the allergy record"}</PatientTaskLink>
   <button type="button" className="button-secondary" onClick={()=>allergyLeft.close(left)}><X aria-hidden="true"/>{lang==="fr"?"Fermer":"Close"}</button></div></div>)}</>;
}
