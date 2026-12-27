/** What may still be open on the record a merge closes: no further step can be recorded on it afterwards. */
const WORK:Record<string,{en:string;fr:string}>={BED_STAY:{en:"bed stay",fr:"séjour au lit"},QUEUE_TICKET:{en:"queue ticket",fr:"ticket de file"},QUEUE_REQUEST:{en:"request waiting for a queue",fr:"demande en attente d’une file"},TRIAGE:{en:"triage",fr:"triage"},
 MEDICINE_ORDER:{en:"medicine order",fr:"prescription"},LAB_ORDER:{en:"laboratory order",fr:"demande de laboratoire"},IMAGING_REQUEST:{en:"imaging request",fr:"demande d’imagerie"}};
/** "1 queue ticket, 2 triage"; "" when nothing is open. */
export const workWords=(w:Record<string,number>|undefined,lang:"en"|"fr")=>Object.entries(w??{}).map(([k,n])=>n+" "+(WORK[k]?.[lang]??k)).join(", ");

/** What the other parts of the hospital hold under the record a merge closes. It is not moved by the merge, so it is shown before someone approves. */
const HELD:{url:string;part:{en:string;fr:string};kinds:Record<string,{en:string;fr:string}>}[]=[
 {url:"/api/billing-and-cashier/proxy/merge-check/",part:{en:"billing",fr:"facturation"},kinds:{OPEN_BILL:{en:"open bill",fr:"facture ouverte"},DEPOSIT:{en:"deposit not used",fr:"acompte non utilisé"}}},
 {url:"/api/scheduling/proxy/merge-check/",part:{en:"appointments",fr:"rendez-vous"},kinds:{APPOINTMENT:{en:"appointment",fr:"rendez-vous"},WAITING_PLACE:{en:"place on the waiting list",fr:"place en liste d’attente"}}},
 {url:"/api/insurance/proxy/merge-check/",part:{en:"insurance",fr:"assurance"},kinds:{COVER:{en:"insurance cover",fr:"couverture d’assurance"},CLAIM:{en:"insurance claim not finished",fr:"dossier d’assurance non terminé"}}},
 {url:"/api/pharmacy/proxy/merge-check/",part:{en:"pharmacy",fr:"pharmacie"},kinds:{MEDICINE_SUPPLY:{en:"medicine supply",fr:"délivrance de médicament"}}},
 {url:"/api/blood-bank/proxy/merge-check/",part:{en:"blood bank",fr:"banque de sang"},kinds:{BLOOD_GROUP:{en:"verified blood group",fr:"groupe sanguin vérifié"},BLOOD_REQUEST:{en:"open blood request",fr:"demande de sang ouverte"},BLOOD_RESERVATION:{en:"bag of blood kept or in use",fr:"poche de sang gardée ou en cours"}}},
 {url:"/api/operations/proxy/M14/merge-check/",part:{en:"theatre",fr:"bloc opératoire"},kinds:{THEATRE_CASE:{en:"operation not finished",fr:"opération non terminée"}}},
 {url:"/api/operations/proxy/M25/merge-check/",part:{en:"transport",fr:"transport"},kinds:{TRIP:{en:"transport not finished",fr:"transport non terminé"}}},
 {url:"/api/referrals/proxy/merge-check/",part:{en:"referrals",fr:"références"},kinds:{REFERRAL:{en:"referral not finished",fr:"référence non terminée"}}}];

export type Held={counts:Record<string,number>;unread:number[];/** Parts this job has no right to see: nobody looked there. */denied?:number[]};
/** Reads every part. A part that is refused to this job is "not checked"; one that fails, is silent or gives no number is "not read", never "nothing". */
export async function readHeld(patientId:string):Promise<Held>{
 const held={counts:{} as Record<string,number>,unread:[] as number[],denied:[] as number[]};
 await Promise.all(HELD.map(async(h,i)=>{
  try{
   const r=await fetch(h.url+patientId.toLowerCase(),{cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"}});
   if(r.status===403){
    // A shift that has not started is not a missing right: that part is read once the person is on shift.
    const why=await r.json().catch(()=>null) as {error?:unknown}|null;
    (why?.error==="workforce_shift_inactive"?held.unread:held.denied).push(i);return;
   }
   const d=r.ok?await r.json() as Record<string,unknown>:null,kinds=Object.keys(h.kinds);
   if(!d||!kinds.every(k=>Number.isInteger(d[k])))held.unread.push(i);else for(const k of kinds)held.counts[k]=d[k] as number;
  }catch{held.unread.push(i);}
 }));
 held.unread.sort();held.denied.sort();return held;
}
/** "Under the record that closes: 1 open bill, 2 appointments …", then what this job may not see, then what could not be read. */
export function heldWords(held:Held,lang:"en"|"fr"):string{
 const fr=lang==="fr",denied=held.denied??[],parts=(of:number[])=>of.map(i=>HELD[i].part[lang]).join(", "),some=HELD.flatMap(h=>Object.entries(h.kinds)).filter(([k])=>held.counts[k]>0).map(([k,w])=>held.counts[k]+" "+w[lang]);
 return [some.length?(fr?"Aussi sous le dossier à fermer : ":"Also under the record that closes: ")+some.join(", ")+(fr?". La fusion ne les déplace pas : traitez-les ou reprenez-les sur le dossier conservé.":". The merge does not move these: settle them, or take them up again on the record kept.")
   :held.unread.length+denied.length<HELD.length?(fr?"Aucune facture, aucun rendez-vous ni autre élément trouvé sous le dossier à fermer.":"No bill, appointment or other item was found under the record that closes."):"",
  denied.length?(fr?"Non vérifié, car votre poste n’y a pas accès : ":"Not checked, because your job may not see these areas: ")+parts(denied)+(fr?". Demandez à ces services si quelque chose reste ouvert.":". Ask these services whether something is still open there."):"",
  held.unread.length?(fr?"Non lu : ":"Not read: ")+parts(held.unread)+".":""].filter(Boolean).join(" ");
}
