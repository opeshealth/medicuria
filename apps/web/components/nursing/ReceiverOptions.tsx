"use client";
/** The choices of "Hand over to": nurses of the sender's department first, then other nurses, then other staff (lib/nursing/handover-receivers). */
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {handoverReceivers,type Receiver} from "../../lib/nursing/handover-receivers";

const LABELS={en:{ward:"Nurses of your department",nurses:"Other nurses",others:"Other staff"},fr:{ward:"Infirmiers de votre service",nurses:"Autres infirmiers",others:"Autre personnel"}} as const;
export function ReceiverOptions({entries,lang}:{entries:readonly Receiver[];lang:"en"|"fr"}){
 const groups=handoverReceivers(entries,useCurrentStaff());
 return <>{(["ward","nurses","others"] as const).filter(k=>groups[k].length).map(k=><optgroup key={k} label={LABELS[lang][k]}>
  {groups[k].map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName+(e.role?" - "+e.role:"")}</option>)}</optgroup>)}</>;
}
