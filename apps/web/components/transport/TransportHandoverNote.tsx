"use client";
import {useFacilityNumber} from "../../lib/settings/use-facility-codes";

/**
 * Says, beside the Handover step of a trip, whether this hospital asks for the patient's consent and the receiving hospital's acceptance
 * (setting transport_handover_check, off by default) and who confirms each. The service and the database decide; this only explains.
 */
export function TransportHandoverNote({lang}:{lang:"en"|"fr"}){
 const asked=useFacilityNumber("/api/operations/proxy/M25/facility-settings","transport_handover_check"),fr=lang==="fr";
 if(asked===null)return null; // not read: say nothing rather than guess
 return <small role="note">{asked===1
  ?(fr?"Pour un patient, deux références confirmées sont exigées : son consentement au transfert (registre des consentements de l’hôpital) et l’acceptation de l’hôpital receveur (confirmée par cet hôpital)."
   :"For a patient, two confirmed references are needed: their consent to the transfer (the hospital’s consent record) and the receiving hospital’s acceptance (confirmed by that hospital).")
  :(fr?"Cet hôpital ne demande ni la preuve de consentement ni l’acceptation avant la remise. La remise est enregistrée à votre nom."
   :"This hospital does not ask for proof of consent or acceptance before the handover. The handover is recorded in your name.")}</small>;
}
