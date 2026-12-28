import {BadgeCheck,ShieldCheck,ShieldX,User} from "lucide-react";
import s from "./staff-card.module.css";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {IssuedDay} from "./IssuedDay";

/**
 * Public staff identity card check (no sign-in). The QR code on a printed card (components/profile/StaffIdCard.tsx) opens this
 * page with the card's signed token; hr-payroll-core GET /api/v1/hr/public/card-verification answers only what the card shows
 * (name, job, department, staff number, issue date) and whether the card and the employment are current (V736). A forged,
 * reissued or revoked card answers "not valid" without saying why. No business rule lives here.
 */
export const dynamic="force-dynamic";

const copy={
 en:{title:"Staff identity card check",valid:"Valid card: this person is a current member of staff",invalid:"Not valid: this card is not current. Ask the person for another form of identification and inform the hospital.",
  unavailable:"The check is not available right now. Try again later or call the hospital.",missing:"No card code was given. Scan the QR code on the back of the card.",
  name:"Name",job:"Job",department:"Department",staffId:"Staff ID",issued:"Card issued",photo:"Photo held by the hospital",
  note:"This page shows only what is printed on the card. It gives no access to any hospital system.",notRecorded:"Not recorded"},
 fr:{title:"Vérification de la carte professionnelle",valid:"Carte valide : cette personne fait partie du personnel actuel",invalid:"Non valide : cette carte n’est plus en cours. Demandez une autre pièce d’identité et prévenez l’hôpital.",
  unavailable:"La vérification n’est pas disponible pour le moment. Réessayez plus tard ou appelez l’hôpital.",missing:"Aucun code de carte fourni. Scannez le code QR au verso de la carte.",
  name:"Nom",job:"Fonction",department:"Service",staffId:"Matricule",issued:"Carte délivrée",photo:"Photo conservée par l’hôpital",
  note:"Cette page montre uniquement ce qui est imprimé sur la carte. Elle ne donne accès à aucun système de l’hôpital.",notRecorded:"Non renseigné"}
};
type Answer={valid?:boolean;name?:string;jobTitle?:string|null;department?:string|null;staffNumber?:string;issuedAt?:string};

/** Asks the human resources service whether the card is valid. Null means it could not be asked; that is never shown as "not valid". */
async function check(token:string):Promise<Answer|null>{
 const raw=process.env.MEDICURIA_HR_API_ORIGIN;
 if(!raw||!/^MCV1\.[A-Za-z0-9_-]{10,120}\.[A-Za-z0-9_-]{10,80}$/.test(token))return raw?{valid:false}:null;
 try{
  const url=new URL("/api/v1/hr/public/card-verification",new URL(raw).origin);
  url.searchParams.set("token",token);
  const r=await fetch(url,{cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(6000)});
  if(!r.ok)return null;
  const d=await r.json();
  return d&&typeof d==="object"?d as Answer:null;
 }catch{return null;}
}

/** Shows whether a staff card is valid: yes, no, or could not be checked. */
export default async function StaffCardCheck({searchParams}:{searchParams:Promise<{token?:string;lang?:string}>}){
 const p=await searchParams;
 const t=copy[p.lang==="fr"?"fr":"en"];
 const token=typeof p.token==="string"?p.token.trim():"";
 const a=token?await check(token):undefined;
 const v=(x?:string|null)=>x&&x.trim()?x:t.notRecorded;
 return <main className={s.shell} lang={p.lang==="fr"?"fr":"en"}>
  <section className={s.card} aria-labelledby="card-check-title">
   <h1 id="card-check-title" className={s.head}><BadgeCheck aria-hidden="true"/>{t.title}</h1>
   {!token?<p className={s.note}>{t.missing}</p>
    :a==null?<p className={`${s.verdict} ${s.bad}`} role="status"><ShieldX aria-hidden="true"/>{t.unavailable}</p>
    :a.valid?<>
     <p className={`${s.verdict} ${s.ok}`} role="status"><ShieldCheck aria-hidden="true"/>{t.valid}</p>
     <div className={s.person}>
      <div className={s.photo} role="img" aria-label={t.photo}><User aria-hidden="true"/></div>
      <dl className={s.facts}>
       <dt>{t.name}</dt><dd>{v(a.name)}</dd>
       <dt>{t.job}</dt><dd>{v(jobTitle(a.jobTitle,p.lang==="fr"?"fr":"en"))}</dd>
       <dt>{t.department}</dt><dd>{v(departmentName(a.department,p.lang==="fr"?"fr":"en"))}</dd>
       <dt>{t.staffId}</dt><dd>{v(a.staffNumber)}</dd>
       <dt>{t.issued}</dt><dd>{a.issuedAt&&a.issuedAt!=="null"?<IssuedDay at={a.issuedAt}/>:t.notRecorded}</dd>
      </dl>
     </div>
    </>
    :<p className={`${s.verdict} ${s.bad}`} role="status"><ShieldX aria-hidden="true"/>{t.invalid}</p>}
   <p className={s.note}>{t.note}</p>
  </section>
 </main>;
}
