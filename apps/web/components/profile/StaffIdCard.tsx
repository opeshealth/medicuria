"use client";
/**
 * The one staff identity card (front and back) used by every profile page that shows it: My profile and the doctor profile.
 * Drawn in 2-doctor.html doctorPage() (waves, chip, seal, face, slot, micro, front, back; lines 1137-1161), styled by
 * staff-id-card.module.css only. Everything printed comes from the signed-in staff record and the hospital profile (name, seal,
 * address, telephone). The photo is the one of the staff file (V1590). What no service sends (blood group) shows "Not recorded". When HR has issued the card (V736,
 * GET /me/card), the QR code opens /verify/staff-card with the signed card token (not a credential); otherwise it holds the staff ID.
 */
import {Building2,Printer,User} from "lucide-react";
import {useEffect,useMemo,useRef,useState} from "react";
import qrcode from "qrcode-generator";
import {Panel} from "../dashboards/kit";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {printDocument} from "../print/PrintPreview";
import {drawingOf} from "../print/print-page";
import {day} from "./profile-ui";
import type {Contacts,Credential,Employment,Lang} from "./profile-ui";
import {StaffFace,useStaffPhoto} from "./StaffPhoto";
import s from "./staff-id-card.module.css";
import {departmentName,jobTitle} from "../../lib/service-names";
import {useHospitalName} from "../../lib/hospital-name";

const copy={
 en:{title:"Staff identity card — front and back",print:"Print card",card:"Staff identity card",front:"front",back:"back",staffId:"Staff ID",blood:"Blood",validTo:"Valid to",
  verify:"Scan to verify",qrOnly:"Not connected: card verification. The code holds the staff ID only.",council:"Licence or council no.",department:"Department",
  issued:"Date issued",emergency:"Emergency contact",onFile:"On file",notRecorded:"Not recorded",holder:"Holder's signature",director:"Hospital Director",
  belongs:"This card belongs to {h}. Wear it visibly on duty. If found, please return it to the hospital.",theHospital:"the hospital",
  noHospital:"Hospital name not set in hospital settings",noContact:"Address and telephone not set in hospital settings",photo:"Photo not recorded",
  qr:"QR code with the staff ID",bars:"Barcode with the staff ID",
  signed:"Scan with a phone camera to check this card is current.",notIssued:"Card not yet issued by HR. The code holds the staff ID only.",stopped:"Card stopped by HR. The code holds the staff ID only.",qrSigned:"QR code that verifies this card"},
 fr:{title:"Carte professionnelle — recto et verso",print:"Imprimer la carte",card:"Carte professionnelle",front:"recto",back:"verso",staffId:"Matricule",blood:"Groupe",validTo:"Valable jusqu’au",
  verify:"Scanner pour vérifier",qrOnly:"Non connecté : vérification de la carte. Le code contient uniquement le matricule.",council:"N° d’ordre ou d’autorisation",department:"Service",
  issued:"Date de délivrance",emergency:"Personne à prévenir",onFile:"Enregistrée",notRecorded:"Non renseigné",holder:"Signature du titulaire",director:"Directeur de l’hôpital",
  belongs:"Cette carte appartient à {h}. Portez-la de façon visible en service. Si vous la trouvez, merci de la rapporter à l’hôpital.",theHospital:"l’hôpital",
  noHospital:"Nom de l’hôpital non défini dans les paramètres",noContact:"Adresse et téléphone non définis dans les paramètres",photo:"Photo non enregistrée",
  qr:"Code QR contenant le matricule",bars:"Code-barres contenant le matricule",
  signed:"Scannez avec l’appareil photo d’un téléphone pour vérifier que la carte est valide.",notIssued:"Carte pas encore délivrée par les RH. Le code contient uniquement le matricule.",stopped:"Carte arrêtée par les RH. Le code contient uniquement le matricule.",qrSigned:"Code QR qui vérifie cette carte"}
};

/* Code 39 (public staff ID only). Each symbol: 9 elements, wide = 1. */
const C39:Record<string,string>={"0":"000110100","1":"100100001","2":"001100001","3":"101100000","4":"000110001","5":"100110000","6":"001110000","7":"000100101","8":"100100100","9":"001100100",
 A:"100001001",B:"001001001",C:"101001000",D:"000011001",E:"100011000",F:"001011000",G:"000001101",H:"100001100",I:"001001100",J:"000011100",K:"100000011",L:"001000011",M:"101000010",
 N:"000010011",O:"100010010",P:"001010010",Q:"000000111",R:"100000110",S:"001000110",T:"000010110",U:"110000001",V:"011000001",W:"111000000",X:"010010001",Y:"110010000",Z:"011010000",
 "-":"010000101",".":"110000100"," ":"011000100","*":"010010100"};
function Barcode({value,label}:{value:string;label:string}){
 const text="*"+value.toUpperCase().replace(/[^0-9A-Z.\- ]/g,"-")+"*";
 const rects:{x:number;w:number}[]=[];let x=0;
 for(const ch of text){const p=C39[ch]??C39["-"];for(let i=0;i<9;i++){const w=p[i]==="1"?3:1;if(i%2===0)rects.push({x,w});x+=w;}x+=1;}
 return <svg viewBox={`0 0 ${x} 34`} width="200" height="34" fill="var(--navy)" role="img" aria-label={label+" "+value} preserveAspectRatio="none">{rects.map((r,i)=><rect key={i} x={r.x} y="0" width={r.w} height="34"/>)}</svg>;
}

/** The holder line as drawn ("J. K. Mensah"): initials of the given names, then the family name. */
function signatureName(given?:string|null,family?:string|null){
 const ini=(given??"").split(/[\s.]+/).filter(Boolean).map(w=>w[0]!.toUpperCase()+".").join(" ");
 return [ini,family??""].filter(Boolean).join(" ");
}

function Waves(){
 const lines=(c:string,n:number,dy:number,amp:number,w:number)=><g stroke={c} strokeWidth={w}>{Array.from({length:n},(_,i)=>{const y=150+i*dy;return <path key={i} d={`M-10 ${y}C60 ${y-amp} 120 ${y+amp} 180 ${y}S300 ${y-amp} 350 ${y}`}/>;})}</g>;
 const rose=(x:number,y:number,r:number,c:string)=><g stroke={c} strokeWidth=".7">{Array.from({length:30},(_,i)=><ellipse key={i} cx={x} cy={y} rx={r} ry={r*.34} transform={`rotate(${i*6} ${x} ${y})`}/>)}<circle cx={x} cy={y} r={r+4}/></g>;
 return <svg className={s.waves} viewBox="0 0 340 540" preserveAspectRatio="none" fill="none" aria-hidden="true"><g opacity=".34">{lines("#0F8B9D",40,10,34,.8)}{lines("#104766",40,10,-34,.5)}</g><g opacity=".55">{rose(262,392,74,"#0F8B9D")}{rose(46,500,52,"#B8923B")}</g></svg>;
}
const Chip=()=><svg className={s.chip} width="46" height="36" viewBox="0 0 46 36" aria-hidden="true"><rect x=".5" y=".5" width="45" height="35" rx="6" fill="#D8B45A" stroke="#8C6D22"/><g stroke="#8C6D22" fill="none"><path d="M0 12h15M0 24h15M31 12h15M31 24h15M23 0v9M23 27v9"/><rect x="15" y="9" width="16" height="18" rx="4"/></g></svg>;
const DrawnSeal=()=><svg className={s.seal} viewBox="0 0 70 70" aria-hidden="true"><g fill="none" stroke="#B8923B">{Array.from({length:12},(_,i)=><ellipse key={i} cx="35" cy="35" rx="32" ry="12" transform={`rotate(${i*15} 35 35)`} strokeWidth=".5"/>)}<circle cx="35" cy="35" r="33" strokeWidth="2"/></g><circle cx="35" cy="35" r="16" fill="#B8923B"/><path d="M32 26h6v6h6v6h-6v6h-6v-6h-6v-6h6z" fill="#fff"/></svg>;
function Face({label,children}:{label:string;children:React.ReactNode}){
 return <article className={s.face} aria-label={label}><Waves/><div className={s.rule}/><div className={s.inner}>{children}<div className={s.slot} aria-hidden="true"/></div></article>;
}

export type IssuedCard={status:string;token:string|null;issuedAt?:string;revokedAt?:string|null};
/** Front and back faces only (no panel), for pages that wrap the card in their own section. */
export function StaffIdCardFaces({lang,employment,profile,credentials=[],issued,photoOf}:{lang:Lang;employment:Employment;profile:Contacts|null;credentials?:Credential[];
 /** The card of the person shown, when somebody else prints it. Absent: the signed-in person's own card is read. */
 issued?:IssuedCard;
 /** The staff file whose photo stands on the card, with `issued`. Absent: the signed-in person's own photo. */
 photoOf?:string}){
 const t=copy[lang];
 const hospital=useFacilityProfile().values,hospitalName=useHospitalName(lang);
 const staffId=employment.staffId??employment.staffNumber;
 const [own,setOwn]=useState<IssuedCard|null>(null),card=issued??own,theirs=!!issued;
 useEffect(()=>{if(theirs)return;let live=true;
  fetch("/api/hr/proxy/me/card",{cache:"no-store",headers:{Accept:"application/json"}}).then(r=>r.ok?r.json():null).then(d=>{if(live&&d&&typeof d.status==="string")setOwn(d);}).catch(()=>{});
  return()=>{live=false;};},[theirs]);
 const {picture}=useStaffPhoto(photoOf??(theirs?undefined:null)),fullName=`${employment.givenName} ${employment.familyName}`;
 const verifyUrl=card?.token&&typeof window!=="undefined"?`${window.location.origin}/verify/staff-card?token=${encodeURIComponent(card.token)}`:null;
 const qr=useMemo(()=>{const q=qrcode(0,"M");q.addData(verifyUrl??staffId);q.make();return q.createDataURL(3,2);},[staffId,verifyUrl]);
 const seal=hospital.sealBase64&&hospital.sealMediaType?`data:${hospital.sealMediaType};base64,${hospital.sealBase64}`:null;
 const licence=credentials.find(c=>(c.kind==="LICENCE"||c.kind==="REGISTRATION")&&c.status!=="WITHDRAWN");
 const contact=[hospital.address,hospital.city,hospital.phone].filter(Boolean).join(" · ");
 const hName=hospitalName??t.noHospital;
 const micro=(`${(hospitalName??"").toUpperCase()} · ${staffId} · `).repeat(8);
 return <div className={s.cards} data-print-card="">
  <Face label={t.card+", "+t.front}>
   <div className={s.head}>
    <svg className={s.headBg} viewBox="0 0 340 146" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H340V112C260 150 120 96 0 138Z" fill="#0F8B9D"/><path d="M0 0H340V96C250 136 130 78 0 120Z" fill="#104766"/></svg>
    <div className={s.headText}><Building2 aria-hidden="true"/><b>{hName}</b><span>{t.card}</span></div>
   </div>
   {picture?<div className={s.photo}><StaffFace picture={picture} name={fullName} initials=""/></div>:<div className={s.photo} role="img" aria-label={t.photo}><User aria-hidden="true"/><small>{t.photo}</small></div>}
   {seal?<img className={s.seal} src={seal} alt=""/>:<DrawnSeal/>}
   <Chip/>
   <div className={s.name}><b>{employment.givenName} {employment.familyName}</b><span>{departmentName(employment.departmentName,lang)||t.notRecorded}</span></div>
   <div className={s.role}>{jobTitle(employment.positionTitle,lang)||t.notRecorded}</div>
   <dl className={s.facts}>
    <div><dt>{t.staffId}</dt><dd>{staffId}</dd></div>
    <div><dt>{t.blood}</dt><dd>{t.notRecorded}</dd></div>
    <div><dt>{t.validTo}</dt><dd>{licence?.expiresOn?day(licence.expiresOn):t.notRecorded}</dd></div>
   </dl>
   <div className={s.bars}><Barcode value={staffId} label={t.bars}/></div>
   <div className={s.micro} aria-hidden="true">{micro}</div>
  </Face>
  <Face label={t.card+", "+t.back}>
   <div className={s.backBar}/>
   <div className={s.backBody}>
    <div className={s.qrRow}><img src={qr} alt={verifyUrl?t.qrSigned:t.qr+" "+staffId}/><div><b>{t.verify}</b><br/><span className={s.muted}>{verifyUrl?t.signed:card?.status==="REVOKED"?t.stopped:card?t.notIssued:t.qrOnly}</span></div></div>
    <dl className={s.backFacts}>
     <dt>{t.council}</dt><dd>{licence?.number??t.notRecorded}</dd>
     <dt>{t.department}</dt><dd>{departmentName(employment.departmentName,lang)||t.notRecorded}</dd>
     <dt>{t.issued}</dt><dd>{card?.status==="ACTIVE"&&card.issuedAt?showTime(card.issuedAt,{part:"date"}):t.notRecorded}</dd>
     <dt>{t.emergency}</dt><dd>{profile?.emergencyName||profile?.emergencyPhone?t.onFile:t.notRecorded}</dd>
    </dl>
    <div className={s.sig}>{signatureName(employment.givenName,employment.familyName)}</div><div className={s.muted}>{t.holder}</div>
    <div className={s.sig2}/><div className={s.muted}>{t.director}</div>
    <p className={s.belongs}>{t.belongs.replace("{h}",hospitalName??t.theHospital)}</p>
   </div>
   <div className={s.foot}>{contact||t.noContact}</div>
  </Face>
 </div>;
}

/** Prints the two faces at the size they are drawn, side by side on one sheet to cut out. */
export function printStaffCard(faces:HTMLElement|null,staffId:string,lang:Lang){
 const cards=faces?.matches("[data-print-card]")?faces:faces?.querySelector<HTMLElement>("[data-print-card]");
 if(!cards)return;
 const {html,css}=drawingOf(cards);
 printDocument({kind:"label",title:copy[lang].card,bare:true,label:{width:210,height:297},sections:[{type:"drawing",html:'<div style="padding-top:12mm">'+html+"</div>",css}],record:{kind:"STAFF_ID_CARD",ref:staffId}},lang);
}

/** The card inside its own panel with the Print action (My profile). */
export function StaffIdCard({lang,employment,profile,credentials}:{lang:Lang;employment:Employment;profile:Contacts|null;credentials?:Credential[]}){
 const t=copy[lang],faces=useRef<HTMLDivElement>(null);
 return <Panel title={t.title} action={<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>printStaffCard(faces.current,employment.staffId??employment.staffNumber,lang)}><Printer aria-hidden="true"/>{t.print}</button>}>
  <div ref={faces}><StaffIdCardFaces lang={lang} employment={employment} profile={profile} credentials={credentials}/></div>
 </Panel>;
}
