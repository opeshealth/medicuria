/** Every visible word of the drawn patient record (2-doctor.html: profile(), <ICO> action bar, <FIN>, <PRT>, <HIS>, list bars), English as drawn, and French. */
export type Lang="en"|"fr";
const en={
 // banner and strip (<FIN> strip)
 years:"years",mrn:"MRN",female:"Female",male:"Male",sexNotRecorded:"Not recorded",urgent:"Urgent",noAllergy:"No known allergy",allergy:"Allergy",
 allergyUnread:"Allergies not read",allergyLoading:"Reading allergies…",qrAlt:"Patient QR code (wristband and card)",nameLoading:"Loading name…",nameUnknown:"Name not known",
 status:"Status",outpatient:"Outpatient (not admitted)",admittedDay:"Admitted · day {n}",admittedShortState:"Admitted",ward:"Ward",bed:"Bed",totalBill:"Total bill",stillToPay:"Still to pay",
 notRead:"Not read",reading:"Reading…",
 // action bar (<ICO> ACTS)
 actions:"Record actions",consult:"Consult",recordVitals:"Record vitals",orderLab:"Order lab",orderImaging:"Order imaging",prescribe:"Prescribe",issueDocument:"Issue document",
 refer:"Refer",followUp:"Follow-up",admit:"Admit",printSummary:"Print summary",
 // tabs (PTABS)
 tabs:"Record sections",summary:"Summary",triage:"Triage",consultations:"Consultations ({n})",vitals:"Vitals",results:"Results",orders:"Orders & prescriptions",
 problemsAllergies:"Problems & allergies",notes:"Notes",visits:"Visits",docsRefs:"Documents & referrals",admission:"Admission",bills:"Bills & payments",
 // Summary
 today:"Today",triageAt:"Triage {time}",waitingFor:"waiting {x}",triageAnswers:"Triage answers",allergies:"Allergies",latestVitals:"Latest vital signs",all:"All",
 problems:"Problems",recentResults:"Recent results",currentMeds:"Current medicines",
 // Triage
 repeatTriage:"Repeat triage",questionAsked:"Question asked at triage",answer:"Answer",mainComplaint:"Main complaint",sinceWhen:"Since when",stiffQ:"Stiff neck or confusion",
 takenQ:"Taken any medicine",pregnantQ:"Could you be pregnant",painScore:"Pain score",acuityGiven:"Acuity given",notAsked:"Not recorded at triage",
 // Consultations (<HIS>)
 consultTitle:"Consultations — {n} completed",inProgressPart:", 1 in progress",date:"Date",reason:"Reason",diagnosis:"Diagnosis",doctor:"Doctor",view:"View",
 continue:"Continue",startConsult:"Start consultation",inProgress:"In progress",signed:"Signed",noEarlier:"No earlier consultations.",pastTitle:"Consultation · {date}",
 item:"Item",detail:"Detail",patient:"Patient",planTreatment:"Plan and treatment",state:"State",signedCannotChange:"A signed consultation cannot be changed; an addendum is added instead.",
 // Vitals
 vitalSigns:"Vital signs",temperature:"Temperature",bloodPressure:"Blood pressure",pulse:"Pulse",oxygen:"Oxygen (SpO₂)",breathing:"Breathing",weight:"Weight",
 time:"Time",tempC:"Temp °C",spo2:"SpO₂",todayAt:"Today {time}",
 // Results
 resultsTitle:"Results and reports",test:"Test",result:"Result",preview:"Preview",
 // Orders
 prescriptions:"Prescriptions",medicine:"Medicine",dose:"Dose",order:"Order",labTest:"Laboratory test",imaging:"Imaging",blood:"Blood",
 // Problems and allergies
 problem:"Problem",addDiagnosis:"Add diagnosis",addAllergy:"Add allergy",
 // Notes
 note:"Note",author:"Author",
 // Visits
 visitsTitle:"Visits and appointments",visit:"Visit",clinician:"Clinician",bookFollowUp:"Book follow-up",outpatientVisit:"Outpatient",appointment:"Appointment",
 // Documents and referrals
 documents:"Documents",newDocument:"New document",document:"Document",referrals:"Referrals",open:"Open",noReferral:"No referral yet.",
 steps:["Sent","Received","Accepted","Seen"],declined:"Declined",cancelled:"Cancelled",closed:"Closed",
 // Admission (<FIN>)
 admitted:"Admitted",days:"Days",admittingDoctor:"Admitting doctor",nurseInCharge:"Nurse in charge",expectedDischarge:"Expected discharge",notSet:"Not set",
 notAdmitted:"{name} is not admitted.",wardRound:"Ward round",transfer:"Transfer",discharge:"Discharge",alreadyAdmitted:"Already admitted",
 // Bills (<FIN>)
 billsTitle:"Bills and payments",printStatement:"Print statement of account",totalCharges:"Total charges",paid:"Paid",insurance:"Insurance",noInsurance:"No insurance on file",
 insured:"Insured",amount:"Amount",unpaid:"Unpaid",viewOnly:"View only. Payments are taken by the cashier.",
 // list bars (<DOCX> lists)
 search:"Search this list",showing:"Showing {a}–{b} of {n}",nothingMatches:"Nothing matches.",pageN:"Page {n}",details:"Details",sort:"Sort",
 // panels
 close:"Close",recordVitalsTitle:"Record vital signs",temperatureC:"Temperature (°C)",pulseField:"Pulse",breathingRate:"Breathing rate",spo2Pct:"SpO₂ (%)",weightKg:"Weight (kg)",
 saveVitals:"Save vital signs",vitalsSaved:"Vital signs saved ✓ ({n})",vitalsOut:"{x}: check the value ({min}–{max})",vitalsBpShape:"Blood pressure: write it as 120/80, the first number higher",
 vitalsNone:"Write at least one vital sign",vitalsPartial:"Some readings were saved before the service refused the next one.",vitalsUnknown:"No answer from the service. Press Save again: nothing is saved twice.",
 admitTitle:"Admit patient",admitSent:"Admission requested. The bed manager chooses the ward and bed.",admitNeedsReason:"Write the reason for admission",
 notSaved:"Not saved",
 // previews
 labReport:"Laboratory result report",imagingReport:"Imaging report",rxTitle:"Prescription",analyte:"Analyte",unit:"Unit",range:"Range",fromLab:"From the laboratory",
 study:"Study",findings:"Findings",conclusion:"Conclusion",print:"Print",critical:"Critical finding",
 // visit summary (<PRT>)
 summaryPanel:"Visit summary · {name}",summaryPaper:"Visit summary — everything that happened",reference:"Reference",stepByStep:"Today, step by step",what:"What happened",by:"By",
 registered:"Registered at the front desk",triageEvent:"Triage: {x}",consultEvent:"Consultation with the doctor",requestsSent:"Requests sent: {x}",resultsReceived:"Results received",signedEvent:"Consultation signed",
 triageAndVitals:"Triage and vital signs",complaint:"Complaint",since:"Since",temp:"Temp",historyExam:"History and examination",notYetWritten:"Not yet written.",
 dxPlan:"Diagnosis and plan",notYetRecorded:"Not yet recorded.",testsScans:"Tests, scans and blood",request:"Request",waiting:"Waiting",noneRequested:"None requested today.",
 medsPrescribed:"Medicines prescribed",howOften:"How often",daysCol:"Days",nonePrescribed:"None prescribed today.",notAdmittedDot:"Not admitted.",
 admittedLine:"Admitted {date} to {ward}, bed {bed}.",refsDocs:"Referrals and documents",type:"Type",referral:"Referral",noneDot:"None.",problemsOnRecord:"Problems on record",noneRecorded:"None recorded",
 allergyLabel:"Allergy",noneKnown:"None known",statusLabel:"Status",outpatientShort:"Outpatient",admittedPlace:"Admitted · {ward}, bed {bed}",printedBy:"Printed: {date} by {who}",
 doctorSign:"Doctor's signature",cashierSign:"Doctor / Cashier signature",patientSign:"Patient signature",confidential:"Confidential.",
 // statement (<PRT>)
 statementPanel:"Statement of account · {name}",statementTitle:"Statement of account",chargesPayments:"Charges and payments",charged:"Charged",balance:"Balance",summaryH:"Summary",
 totalPaid:"Total paid",amountToPay:"Amount to pay",claimNotDeducted:" (claim not yet deducted)",
 // read states
 loading:"Loading…",denied:"Your role cannot see this.",failed:"This could not be read. It does not mean there is nothing.",
 // reasons for drawn actions that cannot run here (screen readers)
 whyNoVisit:"There is no open visit for this patient, so nothing can be recorded from the record. Start a consultation first.",
 whyNoDocument:"Issuing a document is not connected to the patient record yet.",
 whyNoRefer:"Referring is not connected to the patient record yet. Use the Referrals page.",
 whyNoFollowUp:"Booking a follow-up needs a free appointment slot, which is not offered from the record yet. Use the Appointments page.",
 whyNoBlood:"Blood cannot be requested from the consultation yet.",
 whyNoRepeatTriage:"Repeat triage is started by the nursing team from the patient queue; it cannot be started from the record.",
 whyNoAllergyAdd:"Recording an allergy is not connected to the patient record yet.",
 whyNoWard:"The ward and bed are chosen by the bed manager when the admission request arrives.",
 whyNoWardRound:"The ward round is not connected to the patient record yet.",whyNoTransfer:"Transfer is not connected to the patient record yet.",
 whyNoDischarge:"Discharge is not connected to the patient record yet.",whyNoReferralOpen:"Opening a referral is not connected to the patient record yet.",
 whyNoDocuments:"Issued documents are not stored yet, so there is no list to read.",
 whyNotRecorded:"Not recorded",whyClinicianUnknown:"The visit list does not say who saw the patient.",
 whyNoStatement:"The bill could not be read, so there is no statement to print.",
};
export type Words={[K in keyof typeof en]:(typeof en)[K] extends readonly string[]?readonly string[]:string};
const fr:Words={
 years:"ans",mrn:"N° dossier",female:"Femme",male:"Homme",sexNotRecorded:"Non renseigné",urgent:"Urgent",noAllergy:"Aucune allergie connue",allergy:"Allergie",
 allergyUnread:"Allergies non lues",allergyLoading:"Lecture des allergies…",qrAlt:"Code QR du patient (bracelet et carte)",nameLoading:"Chargement du nom…",nameUnknown:"Nom inconnu",
 status:"Statut",outpatient:"Ambulatoire (non hospitalisé)",admittedDay:"Hospitalisé · jour {n}",admittedShortState:"Hospitalisé",ward:"Service",bed:"Lit",totalBill:"Total facturé",stillToPay:"Reste à payer",
 notRead:"Non lu",reading:"Lecture…",
 actions:"Actions du dossier",consult:"Consulter",recordVitals:"Saisir les constantes",orderLab:"Demander une analyse",orderImaging:"Demander une imagerie",prescribe:"Prescrire",issueDocument:"Délivrer un document",
 refer:"Orienter",followUp:"Suivi",admit:"Hospitaliser",printSummary:"Imprimer le résumé",
 tabs:"Sections du dossier",summary:"Résumé",triage:"Triage",consultations:"Consultations ({n})",vitals:"Constantes",results:"Résultats",orders:"Demandes et ordonnances",
 problemsAllergies:"Problèmes et allergies",notes:"Notes",visits:"Venues",docsRefs:"Documents et orientations",admission:"Hospitalisation",bills:"Factures et paiements",
 today:"Aujourd’hui",triageAt:"Triage {time}",waitingFor:"attend depuis {x}",triageAnswers:"Réponses du triage",allergies:"Allergies",latestVitals:"Dernières constantes",all:"Tout",
 problems:"Problèmes",recentResults:"Résultats récents",currentMeds:"Médicaments en cours",
 repeatTriage:"Refaire le triage",questionAsked:"Question posée au triage",answer:"Réponse",mainComplaint:"Motif principal",sinceWhen:"Depuis quand",stiffQ:"Raideur de la nuque ou confusion",
 takenQ:"A pris un médicament",pregnantQ:"Grossesse possible",painScore:"Score de douleur",acuityGiven:"Priorité donnée",notAsked:"Non renseigné au triage",
 consultTitle:"Consultations — {n} terminée(s)",inProgressPart:", 1 en cours",date:"Date",reason:"Motif",diagnosis:"Diagnostic",doctor:"Médecin",view:"Voir",
 continue:"Reprendre",startConsult:"Commencer la consultation",inProgress:"En cours",signed:"Signée",noEarlier:"Aucune consultation antérieure.",pastTitle:"Consultation · {date}",
 item:"Rubrique",detail:"Détail",patient:"Patient",planTreatment:"Conduite et traitement",state:"État",signedCannotChange:"Une consultation signée ne peut pas être modifiée ; un additif est ajouté à la place.",
 vitalSigns:"Constantes",temperature:"Température",bloodPressure:"Tension artérielle",pulse:"Pouls",oxygen:"Oxygène (SpO₂)",breathing:"Respiration",weight:"Poids",
 time:"Heure",tempC:"Temp. °C",spo2:"SpO₂",todayAt:"Aujourd’hui {time}",
 resultsTitle:"Résultats et comptes rendus",test:"Examen",result:"Résultat",preview:"Aperçu",
 prescriptions:"Ordonnances",medicine:"Médicament",dose:"Posologie",order:"Demander",labTest:"Analyse de laboratoire",imaging:"Imagerie",blood:"Sang",
 problem:"Problème",addDiagnosis:"Ajouter un diagnostic",addAllergy:"Ajouter une allergie",
 note:"Note",author:"Auteur",
 visitsTitle:"Venues et rendez-vous",visit:"Venue",clinician:"Soignant",bookFollowUp:"Programmer un suivi",outpatientVisit:"Ambulatoire",appointment:"Rendez-vous",
 documents:"Documents",newDocument:"Nouveau document",document:"Document",referrals:"Orientations",open:"Ouvrir",noReferral:"Aucune orientation pour l’instant.",
 steps:["Envoyée","Reçue","Acceptée","Vu"],declined:"Refusée",cancelled:"Annulée",closed:"Clôturée",
 admitted:"Hospitalisé le",days:"Jours",admittingDoctor:"Médecin qui a hospitalisé",nurseInCharge:"Infirmier responsable",expectedDischarge:"Sortie prévue",notSet:"Non fixée",
 notAdmitted:"{name} n’est pas hospitalisé(e).",wardRound:"Visite au lit",transfer:"Transférer",discharge:"Sortie",alreadyAdmitted:"Déjà hospitalisé(e)",
 billsTitle:"Factures et paiements",printStatement:"Imprimer le relevé de compte",totalCharges:"Total des prestations",paid:"Payé",insurance:"Assurance",noInsurance:"Aucune assurance enregistrée",
 insured:"Assuré",amount:"Montant",unpaid:"Non payé",viewOnly:"Lecture seule. Les paiements sont encaissés par la caisse.",
 search:"Rechercher dans cette liste",showing:"Affichage de {a} à {b} sur {n}",nothingMatches:"Aucun résultat.",pageN:"Page {n}",details:"Détails",sort:"Trier",
 close:"Fermer",recordVitalsTitle:"Saisir les constantes",temperatureC:"Température (°C)",pulseField:"Pouls",breathingRate:"Fréquence respiratoire",spo2Pct:"SpO₂ (%)",weightKg:"Poids (kg)",
 saveVitals:"Enregistrer les constantes",vitalsSaved:"Constantes enregistrées ✓ ({n})",vitalsOut:"{x} : vérifiez la valeur ({min}–{max})",vitalsBpShape:"Tension : écrivez-la sous la forme 120/80, le premier chiffre plus élevé",
 vitalsNone:"Saisissez au moins une constante",vitalsPartial:"Certaines mesures ont été enregistrées avant que le service refuse la suivante.",vitalsUnknown:"Pas de réponse du service. Appuyez de nouveau sur Enregistrer : rien n’est enregistré deux fois.",
 admitTitle:"Hospitaliser le patient",admitSent:"Hospitalisation demandée. Le gestionnaire des lits choisit le service et le lit.",admitNeedsReason:"Indiquez le motif de l’hospitalisation",
 notSaved:"Non enregistré",
 labReport:"Compte rendu de laboratoire",imagingReport:"Compte rendu d’imagerie",rxTitle:"Ordonnance",analyte:"Paramètre",unit:"Unité",range:"Valeurs de référence",fromLab:"Selon le laboratoire",
 study:"Examen",findings:"Constatations",conclusion:"Conclusion",print:"Imprimer",critical:"Résultat critique",
 summaryPanel:"Résumé de la venue · {name}",summaryPaper:"Résumé de la venue — tout ce qui s’est passé",reference:"Référence",stepByStep:"Aujourd’hui, étape par étape",what:"Ce qui s’est passé",by:"Par",
 registered:"Enregistré à l’accueil",triageEvent:"Triage : {x}",consultEvent:"Consultation avec le médecin",requestsSent:"Demandes envoyées : {x}",resultsReceived:"Résultats reçus",signedEvent:"Consultation signée",
 triageAndVitals:"Triage et constantes",complaint:"Motif",since:"Depuis",temp:"Temp.",historyExam:"Anamnèse et examen",notYetWritten:"Pas encore rédigé.",
 dxPlan:"Diagnostic et conduite à tenir",notYetRecorded:"Pas encore enregistré.",testsScans:"Analyses, imagerie et sang",request:"Demande",waiting:"En attente",noneRequested:"Aucune demande aujourd’hui.",
 medsPrescribed:"Médicaments prescrits",howOften:"Fréquence",daysCol:"Jours",nonePrescribed:"Aucune prescription aujourd’hui.",notAdmittedDot:"Non hospitalisé(e).",
 admittedLine:"Hospitalisé(e) le {date} en {ward}, lit {bed}.",refsDocs:"Orientations et documents",type:"Type",referral:"Orientation",noneDot:"Aucun.",problemsOnRecord:"Problèmes enregistrés",noneRecorded:"Aucun enregistré",
 allergyLabel:"Allergie",noneKnown:"Aucune connue",statusLabel:"Statut",outpatientShort:"Ambulatoire",admittedPlace:"Hospitalisé(e) · {ward}, lit {bed}",printedBy:"Imprimé : {date} par {who}",
 doctorSign:"Signature du médecin",cashierSign:"Signature du médecin / de la caisse",patientSign:"Signature du patient",confidential:"Confidentiel.",
 statementPanel:"Relevé de compte · {name}",statementTitle:"Relevé de compte",chargesPayments:"Prestations et paiements",charged:"Facturé",balance:"Solde",summaryH:"Récapitulatif",
 totalPaid:"Total payé",amountToPay:"Montant à payer",claimNotDeducted:" (prise en charge pas encore déduite)",
 loading:"Chargement…",denied:"Votre rôle ne permet pas de voir ceci.",failed:"Lecture impossible. Cela ne veut pas dire qu’il n’y a rien.",
 whyNoVisit:"Aucune venue n’est ouverte pour ce patient : rien ne peut être enregistré depuis le dossier. Commencez d’abord une consultation.",
 whyNoDocument:"La délivrance de documents n’est pas encore reliée au dossier du patient.",
 whyNoRefer:"L’orientation n’est pas encore reliée au dossier du patient. Utilisez la page Orientations.",
 whyNoFollowUp:"Programmer un suivi demande un créneau libre, qui n’est pas encore proposé depuis le dossier. Utilisez la page Rendez-vous.",
 whyNoBlood:"Le sang ne peut pas encore être demandé depuis la consultation.",
 whyNoRepeatTriage:"Le triage est refait par l’équipe infirmière depuis la file des patients ; il ne peut pas être lancé depuis le dossier.",
 whyNoAllergyAdd:"L’enregistrement d’une allergie n’est pas encore relié au dossier du patient.",
 whyNoWard:"Le service et le lit sont choisis par le gestionnaire des lits à l’arrivée de la demande d’hospitalisation.",
 whyNoWardRound:"La visite au lit n’est pas encore reliée au dossier du patient.",whyNoTransfer:"Le transfert n’est pas encore relié au dossier du patient.",
 whyNoDischarge:"La sortie n’est pas encore reliée au dossier du patient.",whyNoReferralOpen:"L’ouverture d’une orientation n’est pas encore reliée au dossier du patient.",
 whyNoDocuments:"Les documents délivrés ne sont pas encore conservés : il n’y a pas de liste à lire.",
 whyNotRecorded:"Non renseigné",whyClinicianUnknown:"La liste des venues n’indique pas qui a vu le patient.",
 whyNoStatement:"La facture n’a pas pu être lue : il n’y a pas de relevé à imprimer.",
};
export const WORDS:{en:Words;fr:Words}={en,fr};
/** Fills {name} slots. */
export const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>k in v?String(v[k]):"{"+k+"}");
