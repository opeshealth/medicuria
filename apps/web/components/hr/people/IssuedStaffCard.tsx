"use client";
/** The identity card of a person in their staff file: its state and date, "Issue" for who keeps the staff records (never for oneself),
 *  and the card with its checkable code, printed by the one print engine. */
import {IdCard,Printer} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {call} from "../../../lib/hr/client";
import {showTime} from "../../../lib/facility-profile";
import {InFrontDisclosure} from "../../dashboards/kit";
import {printStaffCard,StaffIdCardFaces,type IssuedCard} from "../../profile/StaffIdCard";
import type {Contacts,Credential,Employment} from "../../profile/profile-ui";
import {Btn,Row} from "./blocks";
import {usePeople} from "./Frame";

export function IssuedStaffCard({staffId,own,employment,contacts,credentials}:{staffId:string;own:boolean;employment:Employment;contacts:Contacts|null;credentials:Credential[]}){
 const p=usePeople();const {t,lang}=p;
 const [card,setCard]=useState<IssuedCard|"failed"|null>(null),faces=useRef<HTMLDivElement>(null),reads=useRef(0);
 const load=useCallback(async()=>{
  const n=++reads.current;
  const r=await call<IssuedCard>("GET",`staff/${staffId}/card`);
  if(n===reads.current)setCard(r.ok&&typeof r.data?.status==="string"?r.data:"failed");
 },[staffId]);
 useEffect(()=>{setCard(null);void load();return()=>{reads.current++;};},[load]);
 const issued=card&&card!=="failed"?card:null,on=(at?:string|null)=>at?showTime(at,{part:"date"}):"—";
 const state=card===null?t("Loading…","Chargement…")
  :!issued?t("The state of the identity card could not be read.","L’état de la carte professionnelle n’a pas pu être lu.")
  :issued.status==="ACTIVE"?t(`Identity card issued on ${on(issued.issuedAt)}.`,`Carte professionnelle délivrée le ${on(issued.issuedAt)}.`)
  :issued.status==="REVOKED"?t(`Identity card stopped on ${on(issued.revokedAt)}.`,`Carte professionnelle arrêtée le ${on(issued.revokedAt)}.`)
  :t("Identity card not issued yet.","Carte professionnelle pas encore délivrée.");
 const issue=()=>p.openForm({title:t("Issue the staff card","Délivrer la carte professionnelle"),ok:t("Issue","Délivrer"),fields:[],
  note:t("Any earlier card of this person stops working. Print the new one here; the person can also print it from My profile, Staff ID card.","Toute carte précédente de cette personne cesse de fonctionner. Imprimez la nouvelle ici ; la personne peut aussi l’imprimer depuis Mon profil, Carte professionnelle."),
  run:(_v,key)=>call("POST",`staff/${staffId}/card`,{key,body:{}}),said:()=>t("Card issued.","Carte délivrée."),onDone:()=>void load()});
 return <><p className="fnote" role="status">{state}</p>
  {own&&<p className="fnote">{t("Nobody issues their own card: another person of Human Resources does it.","Personne ne délivre sa propre carte : une autre personne des Ressources humaines le fait.")}</p>}
  <Row>{!own&&employment.status==="ACTIVE"&&<Btn label={t("Issue the staff card","Délivrer la carte professionnelle")} icon={IdCard} onClick={issue}/>}
   {issued?.status==="ACTIVE"&&issued.token&&<InFrontDisclosure label={t("See and print the card","Voir et imprimer la carte")} icon={Printer} title={t("Staff identity card","Carte professionnelle")}
    description={`${employment.givenName} ${employment.familyName}`} size="wide" lang={lang} initialFocus="close">
    <div ref={faces}><StaffIdCardFaces lang={lang} employment={employment} profile={contacts} credentials={credentials} issued={issued} photoOf={staffId}/></div>
    <Btn kind="p" label={t("Print card","Imprimer la carte")} icon={Printer} onClick={()=>printStaffCard(faces.current,employment.staffId??employment.staffNumber,lang)}/>
   </InFrontDisclosure>}</Row></>;
}
