"use client";
import {Building2,Printer,User} from "lucide-react";
import {useMemo} from "react";
import qrcode from "qrcode-generator";
import {Panel} from "../dashboards/kit";
import {useFacilityProfile} from "../../lib/facility-profile";
import {day} from "./profile-ui";
import type {Contacts,Employment,Lang} from "./profile-ui";
import styles from "./profile.module.css";

const copy={
 en:{title:"Staff identity card, front and back",print:"Print card",card:"Staff identity card",staffId:"Staff ID",department:"Department",position:"Position",
  joined:"Date joined",emergency:"Emergency contact",onFile:"On file",notRecorded:"Not recorded",holder:"Holder’s signature",authority:"Authorised signature",
  qr:"QR code with the staff ID",qrNote:"The code holds the staff ID only. Checking that a card is still valid is not available yet.",
  photo:"No staff photo is stored yet",belongs:"This card belongs to the hospital. Wear it visibly on duty. If found, please return it to the hospital.",
  front:"Front",back:"Back",noHospital:"Hospital name not set in hospital settings"},
 fr:{title:"Carte d’identité professionnelle, recto et verso",print:"Imprimer la carte",card:"Carte d’identité professionnelle",staffId:"Matricule",department:"Service",position:"Poste",
  joined:"Date d’entrée",emergency:"Personne à prévenir",onFile:"Enregistrée",notRecorded:"Non renseigné",holder:"Signature du titulaire",authority:"Signature autorisée",
  qr:"Code QR contenant le matricule",qrNote:"Le code contient uniquement le matricule. La vérification de la validité d’une carte n’est pas encore disponible.",
  photo:"Aucune photo du personnel n’est encore enregistrée",belongs:"Cette carte appartient à l’hôpital. Portez-la de façon visible en service. Si vous la trouvez, merci de la rapporter à l’hôpital.",
  front:"Recto",back:"Verso",noHospital:"Nom de l’hôpital non défini dans les paramètres"}
};

/** The person's own staff card, built from the staff record and the hospital profile. Nothing on it is invented. */
export function StaffIdCard({lang,employment,profile}:{lang:Lang;employment:Employment;profile:Contacts|null}){
 const t=copy[lang];
 const hospital=useFacilityProfile().values;
 const staffId=employment.staffId??employment.staffNumber;
 const name=employment.givenName+" "+employment.familyName;
 const qr=useMemo(()=>{const q=qrcode(0,"M");q.addData(staffId);q.make();return q.createDataURL(4,4);},[staffId]);
 const seal=hospital.sealBase64&&hospital.sealMediaType?`data:${hospital.sealMediaType};base64,${hospital.sealBase64}`:null;
 const emergency=profile?.emergencyName||profile?.emergencyPhone?t.onFile:t.notRecorded;
 const contact=[hospital.address,hospital.city,hospital.phone].filter(Boolean).join(" · ");
 return <Panel title={t.title} action={<button type="button" className="button-primary" onClick={()=>window.print()}><Printer aria-hidden="true"/>{t.print}</button>}>
  <div className={styles.cards} data-print-card>
   <article className={styles.card} aria-label={t.card+", "+t.front}>
    <header className={styles.cardBand}>
     {seal?<img src={seal} alt="" className={styles.cardSeal}/>:<Building2 aria-hidden="true" className="icon-md"/>}
     <strong>{hospital.hospitalName??t.noHospital}</strong><span>{t.card}</span>
    </header>
    <div className={styles.cardPhoto} role="img" aria-label={t.photo}><User aria-hidden="true"/></div>
    <p className={styles.cardName}>{name}</p>
    <p>{employment.positionTitle||t.notRecorded}</p>
    <p className={styles.cardRole}>{employment.departmentName||t.notRecorded}</p>
    <dl className={styles.cardFacts}><div><dt>{t.staffId}</dt><dd>{staffId}</dd></div><div><dt>{t.joined}</dt><dd>{day(employment.hireDate)}</dd></div></dl>
   </article>
   <article className={styles.card} aria-label={t.card+", "+t.back}>
    <div className={styles.cardQr}><img src={qr} alt={t.qr+" "+staffId}/><p>{t.qrNote}</p></div>
    <dl className={styles.cardFacts}>
     <div><dt>{t.position}</dt><dd>{employment.positionTitle||t.notRecorded}</dd></div>
     <div><dt>{t.department}</dt><dd>{employment.departmentName||t.notRecorded}</dd></div>
     <div><dt>{t.emergency}</dt><dd>{emergency}</dd></div>
    </dl>
    <p className={styles.cardLine}>{t.holder}</p>
    <p className={styles.cardLine}>{t.authority}</p>
    <p>{t.belongs}</p>
    {contact&&<footer className={styles.cardFoot}>{contact}</footer>}
   </article>
  </div>
 </Panel>;
}
