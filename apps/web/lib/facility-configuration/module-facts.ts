/**
 * What the control panel knows about each module besides its switch: which modules it needs, what stops for the hospital when it is off, and the
 * service it runs in. Read from the code and docs/architecture/MODULE-MAP.md on 26 December 2026. The switch itself belongs to staff sign-in
 * (contracts/openapi/medicuria-staff-signin-v1.yaml): it takes the rights of the module out of every person's access; records are not touched.
 */
type Locale="en"|"fr";
type Words=readonly [en:string,fr:string];
export type ModuleSwitch={id:string;on:boolean;alwaysOn:boolean;version:number};

/**
 * What a module cannot work without. Orders of tests, scans and medicines name a visit, and visits are opened with the rights of M04.
 * The blood bank has its own requests and asks nothing of the laboratory. The kitchen stops a tray without the allergies (M07) and takes the bed from M04.
 */
export const NEEDS:Readonly<Record<string,readonly string[]>>={
 M02:["M01"],M03:["M01"],M04:["M01"],M05:["M04"],M06:["M01"],M07:["M01"],M08:["M04","M07"],M09:["M08"],M10:["M04"],M11:["M04"],M12:["M04"],M13:["M08"],
 M14:["M04"],M15:["M01"],M16:["M01"],M17:["M01"],M18:["M01"],M19:["M01"],M20:["M19"],M21:["M22"],M26:["M04","M07"],PROGRAMMES:["M01"]
};
/** Every module that loses a part when this one stops, also through another module, in the order of the page. */
export function dependents(id:string,order:readonly string[]):string[]{
 const lost=new Set([id]);
 for(let before=0;before!==lost.size;){before=lost.size;for(const [m,needs] of Object.entries(NEEDS))if(needs.some(n=>lost.has(n)))lost.add(m);}
 lost.delete(id);
 return order.filter(m=>lost.has(m));
}

/** What the staff can no longer do. The modules that are always on have no words: nobody can stop them. */
const STOPS:Readonly<Record<string,Words>>={
 M02:["Booking, moving and cancelling appointments, and the waiting list.","La prise, le déplacement et l’annulation des rendez-vous, et la liste d’attente."],
 M03:["Triage, emergency arrivals and the doctor’s queue.","Le triage, l’arrivée des urgences et la file d’attente du médecin."],
 M04:["Opening a visit, admissions, beds, ward transfers and discharges. Without a visit nobody can order a test, a scan or a medicine.","L’ouverture d’une visite, les admissions, les lits, les transferts et les sorties. Sans visite, personne ne peut demander un examen, une imagerie ou un médicament."],
 M05:["Writing and signing consultation notes and diagnoses.","La rédaction et la signature des notes de consultation et des diagnostics."],
 M06:["Recording vital signs. No new alert is raised for a patient who gets worse.","La saisie des constantes. Aucune nouvelle alerte ne signale un patient qui s’aggrave."],
 M07:["Recording, correcting and confirming allergies.","La saisie, la correction et la confirmation des allergies."],
 M08:["Writing, changing and stopping prescriptions, and the pharmacy’s work on them.","La rédaction, la modification et l’arrêt des ordonnances, et leur traitement par la pharmacie."],
 M09:["The list of doses due, the bedside check and the record of doses given or refused.","La liste des doses à donner, le contrôle au lit du patient et l’enregistrement des doses données ou refusées."],
 M10:["Care plans, ward tasks, shift handovers and maternity records.","Les plans de soins, les tâches du service, les transmissions et les dossiers de maternité."],
 M11:["Laboratory orders, samples, results and the confirmation of critical values.","Les demandes d’analyses, les prélèvements, les résultats et la confirmation des valeurs critiques."],
 M12:["Imaging requests, room bookings, examinations and reports.","Les demandes d’imagerie, la réservation des salles, les examens et les comptes rendus."],
 M13:["Dispensing, handing over medicines and the pharmacy’s stock.","La dispensation, la remise des médicaments et le stock de la pharmacie."],
 M14:["Theatre bookings, safety checklists, operation records and sterile sets.","La réservation du bloc, les listes de contrôle, les dossiers opératoires et le matériel stérile."],
 M15:["Blood donors, blood requests, compatibility tests, issue and the bedside check.","Les donneurs, les demandes de sang, les tests de compatibilité, la délivrance et le contrôle au lit du patient."],
 M16:["Referrals to other hospitals and their answers.","Les références vers d’autres hôpitaux et leurs réponses."],
 M17:["The pages and sessions of the specialty clinics.","Les pages et les séances des consultations spécialisées."],
 M18:["The staff’s work on the patient portal: invitations, answers to messages and the release of results. The portal also closes for patients: they read that the hospital has closed it for now and to call the hospital.","Le travail du personnel sur le portail patient : invitations, réponses aux messages et publication des résultats. Le portail se ferme aussi pour les patients : ils lisent que l’hôpital l’a fermé pour le moment et qu’ils doivent appeler l’hôpital."],
 M19:["Invoices, payments, refunds and the cash desk. Where the hospital asks for payment first, patients cannot pay here and may have to wait.","Les factures, les paiements, les remboursements et la caisse. Si l’hôpital demande le paiement d’abord, les patients ne peuvent pas payer ici et risquent d’attendre."],
 M20:["Insurance cover, prior agreements and claims.","La couverture d’assurance, les accords préalables et les demandes de remboursement."],
 M21:["Purchase requests, orders, deliveries and suppliers.","Les demandes d’achat, les commandes, les livraisons et les fournisseurs."],
 M22:["Receiving, issuing, moving and counting the hospital’s stock.","La réception, la sortie, le transfert et l’inventaire du stock de l’hôpital."],
 M23:["Fault reports, repairs, planned maintenance and the equipment list.","Les signalements de panne, les réparations, l’entretien prévu et la liste des équipements."],
 M24:["Staff files, rosters, leave, attendance and pay.","Les dossiers du personnel, les plannings, les congés, les présences et la paie."],
 M25:["Ambulance and transport requests, vehicles and trips.","Les demandes d’ambulance et de transport, les véhicules et les trajets."],
 M26:["Diet orders, meal plans and trays for the wards.","Les régimes, les menus et les plateaux des services."],
 M27:["Reception, identification, storage and release of the deceased.","L’accueil, l’identification, la conservation et la remise des défunts."],
 M28:["Hospital figures, statistical reports and exports.","Les chiffres de l’hôpital, les rapports statistiques et les exports."],
 M31:["Document templates, and the signing, approval and printing of documents. Plain documents can still be read and written, and the steps, files and corrections kept in the administration registers go on.","Les modèles de documents, ainsi que la signature, l’approbation et l’impression des documents. Les documents simples peuvent toujours être lus et rédigés, et les étapes, fichiers et corrections des registres administratifs continuent."],
 M35:["Adding, testing and pausing partners, and sending their messages again.","L’ajout, le test et la mise en pause des partenaires, et le renvoi de leurs messages."],
 M36:["Adding devices, linking them to patients and taking in their readings.","L’ajout d’appareils, leur lien avec les patients et la réception de leurs mesures."],
 M37:["Reading and answering staff messages and alerts.","La lecture des messages et alertes du personnel, et la réponse."],
 M38:["Taking in entries made without the network, and the settling of conflicts.","La réception des saisies faites sans réseau, et le règlement des conflits."],
 M39:["The pages that prepare, update and move the hospital’s installations.","Les pages qui préparent, mettent à jour et déplacent les installations de l’hôpital."],
 PROGRAMMES:["The pages for malaria, disease surveillance, health coverage and health financing.","Les pages du paludisme, de la surveillance des maladies, de la couverture santé et du financement de la santé."]
};
/** Said first and in red. Each sentence says what really happens: with M07 off the checks go on, on a list nobody can update. */
const SAFETY:Readonly<Record<string,Words>>={
 M07:["This module protects patients. Staff can no longer open the allergy list or record a new allergy, and prescriptions are checked against a list that is out of date. A patient can be given a medicine they are allergic to. Keep the allergies on paper until it is on again.","Ce module protège les patients. Le personnel ne peut plus ouvrir la liste des allergies ni saisir une nouvelle allergie, et les ordonnances sont contrôlées avec une liste qui n’est plus à jour. Un patient peut recevoir un médicament auquel il est allergique. Notez les allergies sur papier jusqu’à la réactivation."],
 M08:["This module protects patients. Nobody can read, write, change or stop a prescription here, and the allergy, interaction and dose checks stop with it. A harmful medicine can no longer be stopped here, and nurses can no longer read what was prescribed. Prescribe on paper until it is on again.","Ce module protège les patients. Personne ne peut plus lire, rédiger, modifier ou arrêter une ordonnance ici, et les contrôles des allergies, des interactions et des doses s’arrêtent avec lui. Un médicament dangereux ne peut plus être arrêté ici, et les infirmiers ne peuvent plus lire ce qui est prescrit. Prescrivez sur papier jusqu’à la réactivation."],
 M09:["This module protects patients. The checks made before a medicine is given stop with it, also the witness for controlled medicines. Doses given are no longer recorded: a patient can miss a dose or get it twice. Record every dose on paper until it is on again.","Ce module protège les patients. Les contrôles avant l’administration d’un médicament s’arrêtent avec lui, y compris le témoin pour les médicaments contrôlés. Les doses données ne sont plus enregistrées : un patient peut manquer une dose ou la recevoir deux fois. Notez chaque dose sur papier jusqu’à la réactivation."],
 M15:["This module protects patients. The blood compatibility and bedside checks stop with it.","Ce module protège les patients. Les contrôles de compatibilité du sang et au lit du patient s’arrêtent avec lui."],
 M37:["This module protects patients. Staff no longer see alerts here, also those for critical results and urgent patients.","Ce module protège les patients. Le personnel ne voit plus les alertes ici, y compris celles des résultats critiques et des patients urgents."]
};
const say=(w:Words|undefined,l:Locale)=>w?w[l==="fr"?1:0]:null;
export const stops=(id:string,l:Locale)=>say(STOPS[id],l);
export const safetyWarning=(id:string,l:Locale)=>say(SAFETY[id],l);

/**
 * When a switch is felt. This web server reads the list every five seconds and then asks for new service tokens (lib/modules-off.mjs), for its pages
 * and for the staff phones, which reach the services through it (api/mobile/v1).
 */
export const takesEffect=(l:Locale)=>l==="fr"
 ?"Sur ordinateur et sur téléphone, le changement suit en quelques secondes, à la page ou à l’action suivante. Personne n’est déconnecté."
 :"On computers and phones it follows within a few seconds, with the next page or step. Nobody is signed out.";

/** The name under which the server watch (GET server-health) reports the service of a module; the catalogue has the short name. */
const PROBE:Readonly<Record<string,string>>={analytics:"analytics-core",audit:"audit-core",clinical:"clinical-core",content:"clinical-content-core",fleet:"cell-lifecycle-core",hr:"hr-payroll-core",
 insurance:"insurance-core",integrations:"integration-management-core",nutrition:"nutrition-core",offline:"offline-sync-core",operations:"operations-core",pharmacy:"pharmacy-core",portal:"portal-core",
 privacy:"privacy-core",programmes:"programmes-core",referrals:"referrals-core",reliability:"reliability-core",scheduling:"scheduling-core",specialty:"specialty-core"};
export type Probe={name:string;up:boolean};
export type ModuleState="off"|"running"|"down"|"unknown";
/** probes null: the server watch could not be read. A service that is not on its list is unknown too, never "running". */
export function moduleState(on:boolean,service:string,probes:readonly Probe[]|null):ModuleState{
 if(!on)return "off";
 const probe=probes?.find(p=>p.name===PROBE[service]);
 return probe?probe.up?"running":"down":"unknown";
}

/** The list of the service, or null when the answer has another shape: half a list is never shown. */
export function readSwitches(json:unknown):ModuleSwitch[]|null{
 const list=(json as {modules?:unknown}|null)?.modules;
 if(!Array.isArray(list)||!list.length)return null;
 const ok=list.every(m=>m&&typeof m.id==="string"&&typeof m.on==="boolean"&&typeof m.alwaysOn==="boolean"&&Number.isSafeInteger(m.version));
 return ok?list.map(({id,on,alwaysOn,version})=>({id,on,alwaysOn,version})):null;
}
/**
 * done: carried out. again: no answer that can be trusted, so the same command is sent again and nothing is done twice. look: the list on the screen
 * was old and is read again. refused: nothing was changed.
 */
export type Outcome="done"|"again"|"look"|"refused";
export function outcome(status:number,code:string):Outcome{
 if(status===200)return "done";
 if(code==="stale_revision"||code==="nothing_changed"||code==="module_always_on"||code==="not_found")return "look";
 return status===0||status===408||status===429||status>=500&&!code.endsWith("not_configured")?"again":"refused";
}
const REFUSED:Readonly<Record<string,Words>>={
 stale_revision:["Someone else changed this module in the meantime. You changed nothing. The list is read again.","Quelqu’un d’autre a modifié ce module entre-temps. Vous n’avez rien modifié. La liste est relue."],
 nothing_changed:["This module was already in that state. The list is read again.","Ce module était déjà dans cet état. La liste est relue."],
 module_always_on:["The platform needs this module: it cannot be switched off. Nothing was changed.","Ce module est indispensable à la plateforme : il ne peut pas être désactivé. Rien n’a été modifié."],
 not_found:["This module is not known to the server. Nothing was changed.","Le serveur ne connaît pas ce module. Rien n’a été modifié."],
 reason_required:["Write the reason, in 5 to 300 characters.","Écrivez le motif, en 5 à 300 caractères."],
 idempotency_conflict:["This was already sent for something else. Close this window and start again.","Ceci a déjà été envoyé pour autre chose. Fermez cette fenêtre et recommencez."],
 not_configured:["Switching modules is not set up on this server. Nothing was changed.","La commande des modules n’est pas installée sur ce serveur. Rien n’a été modifié."],
 identity_not_configured:["Switching modules is not set up on this server. Nothing was changed.","La commande des modules n’est pas installée sur ce serveur. Rien n’a été modifié."],
 csrf_denied:["Nothing was changed. Reload the page, then try again.","Rien n’a été modifié. Rechargez la page, puis réessayez."],
 offline:["You are offline. Nothing was sent now.","Vous êtes hors connexion. Rien n’a été envoyé maintenant."]
};
/** The words of a switch that did not go through. */
export function refusal(status:number,code:string,l:Locale):string{
 const known=say(REFUSED[code],l);
 if(known)return known;
 if(status===401)return l==="fr"?"Votre session est terminée. Reconnectez-vous, puis réessayez.":"Your session has ended. Sign in again, then retry.";
 if(status===403)return l==="fr"?"Votre poste ne permet pas de commander les modules. Rien n’a été modifié.":"Your job may not switch modules. Nothing was changed.";
 if(outcome(status,code)==="again")return l==="fr"?"Pas de réponse claire : c’est peut-être déjà fait. Appuyez de nouveau, rien n’est fait deux fois.":"No clear answer: it may already be done. Press again, nothing is done twice.";
 return l==="fr"?"Le serveur a refusé. Rien n’a été modifié.":"The server refused. Nothing was changed.";
}
