"use client";
/**
 * The administrator screens of the portal drawing that no service feeds yet: Installer (Step · Value or result · State) and Settings, Patient portal
 * (Portal open to patients, Release results after, Patients may ask for appointments, Reason, Discard, Send for approval). They keep their drawn place,
 * read nothing, show no sample row, and say why they are not connected. Contract sketch: docs/drawings/contracts-needed/20-patient-portal.yaml.
 */
import {Dw20} from "../drawn/Dw20";
import {Btn,Card,Head,ListCard,NotConnected,Pill} from "./portal-kit";
import {useStaffList,type AccountRow} from "./PortalStaffDesk";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

type Lang="en"|"fr";
const L={
 en:{installer:"Installer",installerSub:"Steps to put a new hospital server into service.",step:"Step",value:"Value or result",state:"State",record:"Record a step",
  installerNo:"The installer has no service that keeps its steps yet, so none are listed and a step cannot be recorded. Steps are the server check, hospital details, first administrator, services, backup target, certificate and network, and the restore test.",
  portal:"Patient portal",portalSub:"Chosen at installation; a change needs a second person.",open:"Portal open to patients",release:"Release results after",hours:"hours",ask:"Patients may ask for appointments",
  reason:"Reason",discard:"Discard",send:"Send for approval",portalNo:"No service holds these three portal settings yet, so they cannot be read or changed here. Each will be a hospital setting with an industry-standard default, chosen at installation, changed by two people.",
  all:"All",search:"Search this list",sort:"Sort",asListed:"As listed",byName:"By name",nothing:"Nothing here.",export:"Export",printList:"Print list",rule:"Not connected."},
 fr:{installer:"Assistant d'installation",installerSub:"Étapes de mise en service d'un nouveau serveur d'hôpital.",step:"Étape",value:"Valeur ou résultat",state:"État",record:"Noter une étape",
  installerNo:"L'assistant d'installation n'a pas encore de service qui garde ses étapes : aucune n'est listée et une étape ne peut pas être notée. Les étapes sont le contrôle du serveur, l'hôpital, le premier administrateur, les services, la sauvegarde, le certificat et le réseau, l'essai de restauration.",
  portal:"Portail patient",portalSub:"Choisi à l'installation ; un changement exige une seconde personne.",open:"Portail ouvert aux patients",release:"Publier les résultats après",hours:"h",ask:"Les patients peuvent demander un rendez-vous",
  reason:"Motif",discard:"Annuler",send:"Envoyer pour approbation",portalNo:"Aucun service ne garde encore ces trois réglages du portail : ils ne peuvent être ni lus ni modifiés ici. Chacun sera un réglage d'hôpital avec une valeur usuelle par défaut, choisi à l'installation, modifié par deux personnes.",
  all:"Tous",search:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",nothing:"Rien ici.",export:"Exporter",printList:"Imprimer la liste",rule:"Non connecté."}
};
export const installerWords=(lang:Lang)=>({name:L[lang].installer});
export const portalSettingsWords=(lang:Lang)=>({name:L[lang].portal});

export function InstallerScreen({lang}:{lang:Lang}){
 const w=L[lang];
 return <Dw20>
  <Head icon="rocket" title={w.installer} sub={w.installerSub} actions={<Btn primary icon="plus" label={w.record} disabled why={w.installerNo}/>}/>
  <NotConnected title={w.rule}>{w.installerNo}</NotConnected>
  <ListCard<{id:string}> rows={[]} rowKey={r=>r.id} text={r=>r.id} tableLabel={w.installer} exportName="installer" plain={r=>[r.id]} onPrint={()=>undefined}
   t={{all:w.all,search:w.search,sort:w.sort,asListed:w.asListed,byName:w.byName,nothing:w.nothing,export:w.export,printList:w.printList}}
   columns={[{label:w.step,render:r=>r.id},{label:w.value,render:()=>""},{label:w.state,render:()=>""}]}/>
 </Dw20>;
}

export function PortalSettingsScreen({lang}:{lang:Lang}){
 const w=L[lang];
 return <Dw20>
  <Head icon="settings" title={w.portal} sub={w.portalSub}/>
  <NotConnected title={w.rule}>{w.portalNo}</NotConnected>
  <Card title={w.portal}>
   <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()} aria-describedby="pp-settings-no">
    <label className="chk"><input type="checkbox" disabled/> {w.open}</label>
    <label><span>{w.release} ({w.hours})</span><input type="number" disabled/></label>
    <label className="chk"><input type="checkbox" disabled/> {w.ask}</label>
    <label><span>{w.reason}</span><input disabled/></label>
    <div className="cx-row"><Btn icon="arrow-back-up" label={w.discard} disabled why={w.portalNo}/><Btn primary icon="check" label={w.send} disabled why={w.portalNo}/></div>
   </form>
   <p id="pp-settings-no" className="visually-hidden">{w.portalNo}</p>
  </Card>
 </Dw20>;
}

/* ---------- Portal invitations (drawing 20, administrator): the drawn register over the portal accounts the staff desk already keeps.
   Inviting, the identity check and opening stay in the Portal accounts workflow (each step by a different person); this page lists them as drawn. ---------- */
const INV={
 en:{title:"Portal invitations",sub:"Patients invited to the portal and where each invitation stands.",invite:"Invite a patient",send:"Send the invitation",open:"Open",
  record:"Patient record",phone:"Telephone",checked:"Identity checked with",state:"State",notRecorded:"Not recorded",noName:"Name not available",
  New:"New",Active:"Active",Suspended:"Suspended",Closed:"Closed",loading:"Loading the invitations…",fail:"The portal accounts could not be read.",
  phoneWhy:"The portal account does not return the patient's telephone or the identity reference yet; they show as Not recorded.",nothing:"No invitation yet."},
 fr:{title:"Invitations portail",sub:"Patients invités sur le portail et état de chaque invitation.",invite:"Inviter un patient",send:"Envoyer l’invitation",open:"Ouvrir",
  record:"Dossier patient",phone:"Téléphone",checked:"Identité vérifiée avec",state:"État",notRecorded:"Non renseigné",noName:"Nom indisponible",
  New:"Nouvelle",Active:"Active",Suspended:"Suspendue",Closed:"Fermée",loading:"Chargement des invitations…",fail:"Les comptes du portail n’ont pas pu être lus.",
  phoneWhy:"Le compte portail ne renvoie pas encore le téléphone du patient ni la référence d’identité ; ils s’affichent Non renseigné.",nothing:"Aucune invitation pour l’instant."},
} as const;
const invState=(st:string):"New"|"Active"|"Suspended"|"Closed"=>st==="ACTIVE"?"Active":st==="SUSPENDED"?"Suspended":st==="CLOSED"?"Closed":"New";
export const invitationsWords=(lang:Lang)=>({name:INV[lang].title});
export function PortalInvitationsScreen({lang,onWorkflow}:{lang:Lang;onWorkflow:()=>void}){
 const w=INV[lang],l=L[lang];const list=useStaffList<AccountRow&{phone?:string|null;identity_evidence?:string|null}>("accounts");
 const who=usePatientIdentities(list.rows.map(r=>r.subject_ref));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):w.noName;
 const rows=list.rows.map(r=>({...r,label:name(r.subject_ref),st:invState(r.status)}));
 return <Dw20>
  <Head icon="mail-forward" title={w.title} sub={w.sub} actions={<Btn primary icon="plus" label={w.invite} onClick={onWorkflow}/>}/>
  {list.phase==="loading"&&<p role="status">{w.loading}</p>}
  {list.phase!=="loading"&&list.phase!=="ready"&&<p role="alert">{w.fail}</p>}
  <ListCard rows={rows} rowKey={r=>r.id} text={r=>r.label} tableLabel={w.title} exportName="portal-invitations" emptyText={w.nothing} onPrint={()=>window.print()}
   chipOf={r=>({key:r.st,label:w[r.st]})}
   plain={r=>[r.label,r.phone??w.notRecorded,r.identity_evidence??w.notRecorded,w[r.st]]}
   t={{all:l.all,search:l.search,sort:l.sort,asListed:l.asListed,byName:l.byName,nothing:w.nothing,export:l.export,printList:l.printList}}
   columns={[{label:w.record,render:r=><strong>{r.label}</strong>},{label:w.phone,render:r=>r.phone??<span title={w.phoneWhy}>{w.notRecorded}</span>},
    {label:w.checked,render:r=>r.identity_evidence??<span title={w.phoneWhy}>{w.notRecorded}</span>},{label:w.state,render:r=><Pill tone={r.st==="Active"?"ok":r.st==="New"?"warn":r.st==="Suspended"?"urg":"rou"}>{w[r.st]}</Pill>},
    {label:w.open,render:()=><Btn icon="eye" label={w.open} onClick={onWorkflow}/>}]}/>
 </Dw20>;
}
