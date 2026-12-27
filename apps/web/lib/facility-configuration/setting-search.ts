// Finds a setting by the words a hospital person uses, in English and French at once: without accents, with a small typing difference, and with the everyday
// word beside the official one ("wait" finds "queue"). Pure, so it is tested without a browser.
import type {Setting} from "./facility-settings";
import {nameAndWords} from "./setting-view.ts";

export const lettersOnly=(text:string):string[]=>text.replace(/œ/gi,"oe").replace(/æ/gi,"ae").normalize("NFD").replace(/\p{M}+/gu,"").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Words that say nothing about what is looked for. */
const EMPTY=new Set(("a an the of to for in on at by or and is are be it its my our we i do does can may how what where who when which that this with from as if not no change set setting settings many much long "+
 "le la les l un une des du de d et ou a au aux en dans sur par pour est sont qui que quoi quel quelle quels quelles comment ou combien peut son sa ses ce cette mon ma notre nos ne pas s n c changer modifier regler parametre parametres reglage").split(" "));
/** One line for each idea: whichever of its words is typed, the others are looked for too, in both languages. */
const SAME=`
wait waiting queue attente attendre file patienter
delay overdue retard
receipt recu ticket
invoice bill facture billing facturation
price tariff tarif fee cost prix cout frais honoraires
pay payment paid paiement payer regler reglement
cash cashier caisse caissier especes till
discount remise reduction rabais
refund remboursement rembourser
debt owed owing dette impaye creance
insurance insurer payer assurance assureur mutuelle
money currency devise monnaie xaf fcfa franc
bank banque
tax vat tva impot taxe
salary wage payroll payslip salaire paie bulletin
leave holiday vacation absence conge vacances
shift roster rota duty planning garde poste horaire
staff employee worker personnel employe agent
hire recruit recruitment vacancy embauche recrutement
password pin passcode passe
login signin connexion
lock locked block blocked verrouiller verrouillage bloque blocage
session logout timeout inactivity inactivite deconnexion
code otp recovery recuperation
doctor physician medecin docteur
nurse nursing infirmier infirmiere
appointment booking rendez rdv visit
reminder rappel
sms text message
email mail courriel
alert alarm warning alerte alarme
medicine drug medication medicament
prescription ordonnance
pharmacy dispensing dispense pharmacie dispensation delivrance
expiry expire expired expiration peremption perime
stock store stores inventory magasin inventaire
supplier vendor purchase procurement fournisseur achat
lab laboratory laboratoire labo test analyse examen
sample specimen echantillon prelevement
imaging radiology xray scan scanner imagerie radiologie radio echographie ultrasound
blood sang sanguin transfusion
theatre surgery operation operating bloc chirurgie operatoire
bed beds lit lits
ward service unite hospitalisation
admission admit hospitaliser
discharge exit sortie sortant
emergency urgence urgences casualty
triage priority priorite tri
birth delivery maternity labour accouchement naissance maternite
newborn baby babies bebe
vaccine vaccination immunisation vaccin
fever fievre
pressure tension
pulse heart pouls coeur cardiaque
oxygen spo2 oxygene
allergy allergie allergies
dose dosage posologie
round rounds tournee
handover releve transmission
incident accident evenement
death deceased mortuary morgue deces mort
body corps
food meal meals diet repas regime cuisine kitchen
ambulance transport vehicle vehicule
referral referred transfer reference transfert orientation
backup sauvegarde restore restauration
server serveur memory memoire disk disque
offline internet network reseau
language langue english french anglais francais
date calendar calendrier
time hour hours clock heure horloge
print printing printed impression imprimer imprime letterhead entete
logo seal stamp sceau cachet tampon
document file dossier record records
identity identite card carte cni passport passeport
phone telephone mobile portable
consent consentement privacy confidentialite
audit log journal trace history historique
approve approval approbation approuver valider validation
signature sign signer
report reporting rapport statistics statistiques figures chiffres
dhis2 ministry ministere minsante
display screen ecran affichage
attachment upload size piece jointe taille
delete keep retention conserver conservation
reason motif
opening ouverture
address adresse
children child enfant enfants pediatric
pregnant pregnancy enceinte grossesse
controlled narcotic stupefiant opioid controle
witness temoin
interpreter interprete
visitor visiteur
sterile sterilization sterilisation cssd
equipment device machine appareil equipement materiel
maintenance entretien
`.trim().split("\n").map(line=>line.split(" "));
const GROUPS=new Map<string,number[]>();
SAME.forEach((line,i)=>line.forEach(w=>GROUPS.set(w,[...(GROUPS.get(w)??[]),i])));

/** Letters typed, left out, added or swapped, counted up to `max`. */
function apart(a:string,b:string,max:number):number{
 if(Math.abs(a.length-b.length)>max)return max+1;
 let before:number[]=[],row=[...Array(b.length+1).keys()];
 for(let i=1;i<=a.length;i++){
  const next=[i];
  for(let j=1;j<=b.length;j++){
   next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])next[j]=Math.min(next[j],before[j-2]+1);
  }
  before=row;row=next;
 }
 return row[b.length];
}
/** How well a word of a setting answers a typed word: 1 the same, less for its beginning, its plural or a typing difference, 0 not at all. */
function alike(typed:string,word:string,close:boolean):number{
 if(typed===word)return 1;
 if(typed.length>=3&&word.startsWith(typed))return typed.length/word.length>=0.6?0.85:0.6;
 if(word.length>=4&&typed.startsWith(word)&&typed.length-word.length<=2)return 0.8;
 // Short words and numbers have too many neighbours to be guessed.
 if(!close||typed.length<4||typed[0]!==word[0]||/\d/.test(typed))return 0;
 const max=typed.length>=8?2:1;
 return apart(typed,word,max)<=max?0.45:0;
}
type Found=Setting&{findEn?:string;findFr?:string;optionLabels?:Record<string,[string,string]>};
type Entry={s:Setting;words:Map<string,number>};
export type SearchIndex={entries:Entry[];vocabulary:Set<string>};
/** What each setting can be found by, and how much each place says about it: its name most, its help least. */
export function searchIndex(settings:Setting[],areaWords:(s:Setting)=>string):SearchIndex{
 const vocabulary=new Set<string>();
 const entries=settings.map(s=>{
  const words=new Map<string,number>(),f=s as Found;
  const add=(text:string|undefined,weight:number)=>{for(const w of lettersOnly(text??""))if(!EMPTY.has(w)){vocabulary.add(w);if((words.get(w)??0)<weight)words.set(w,weight);}};
  // "(1 = yes, 0 = no)" tells what the numbers mean, not what the setting is about.
  add(nameAndWords(s.labelEn).name,4);add(nameAndWords(s.labelFr).name,4);add(f.findEn,4);add(f.findFr,4);add(areaWords(s),1.5);
  for(const [en,fr] of Object.values(f.optionLabels??{})){add(en,1);add(fr,1);}
  add(s.helpEn,1);add(s.helpFr,1);
  return {s,words};
 });
 return {entries,vocabulary};
}
/** The settings that answer the typed words, the best first. All words count; when no setting has them all, those that miss one are given. */
export function searchSettings(index:SearchIndex,typed:string):Setting[]{
 const all=lettersOnly(typed),asked=all.filter(w=>!EMPTY.has(w)),words=[...new Set(asked.length?asked:all)];
 if(!words.length)return [];
 const known=words.map(w=>{
  const out=new Map<string,number>(),keep=(word:string,n:number)=>{if(n>(out.get(word)??0))out.set(word,n);};
  for(const v of index.vocabulary)keep(v,alike(w,v,false));
  // The other words of the same idea, a little less sure than the word itself. A plural or a typing difference still finds the idea.
  // Only a word nobody wrote like that is taken for a typing difference.
  if(!out.size&&!GROUPS.has(w))for(const v of index.vocabulary)keep(v,alike(w,v,true));
  let ideas=GROUPS.get(w)??GROUPS.get(w.replace(/(?:s|x)$/,""))??[];
  if(!ideas.length&&!out.size&&w.length>=5)ideas=[...GROUPS.keys()].filter(k=>k.length>=4&&alike(w,k,true)>0).flatMap(k=>GROUPS.get(k)!);
  for(const other of new Set(ideas.flatMap(i=>SAME[i])))if(other!==w)for(const v of index.vocabulary)keep(v,0.7*alike(other,v,false));
  return out;
 });
 const rated=index.entries.map((e,at)=>{
  let sum=0,hits=0;
  for(const word of known){let best=0;for(const [w,weight] of e.words){const n=word.get(w);if(n&&n*weight>best)best=n*weight;}if(best){sum+=best;hits++;}}
  return {s:e.s,sum,hits,at};
 }).filter(x=>x.hits);
 const most=Math.max(0,...rated.map(x=>x.hits));
 // With one word in two unknown the answer would be a guess.
 if(most*2<words.length)return [];
 return rated.filter(x=>x.hits===most).sort((a,b)=>b.sum-a.sum||a.at-b.at).map(x=>x.s);
}
