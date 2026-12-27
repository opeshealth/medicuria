"use client";
/** Who signs which document, countersignatures, the reasons for withdrawing a key or a signature: the editor of the documents page, in the dialog of the setting. */
import {StateMessage} from "../../../dashboards/kit";
import {SigningSettings} from "../../../signing/SigningSettings";
import {words} from "../parts";
import {Unread,useRead,type FormProps} from "./governed";

/** The editor draws nothing when it cannot read or the reader may not change; this says which of the two it is. */
export function SigningRules({locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<{canEdit?:boolean}>("/api/operations/proxy/M31/signing-settings");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 if(!answer.data.canEdit)return <StateMessage kind="denied" message={tr("Your job can see the signing rules, not change them.","Votre poste peut voir les règles de signature, pas les modifier.")}/>;
 return <SigningSettings onSaved={onSaved}/>;
}
