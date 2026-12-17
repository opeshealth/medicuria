# Integrator pack: 3-nurse

Source of truth: `3-nurse.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `3-nurse.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `3-nurse.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: alarm, alert-circle, alert-octagon, alert-triangle, arrow-back-up, arrow-down, arrow-left, arrow-right, arrow-up, arrows-exchange, arrows-sort, bed, bell, building-hospital, calendar, calendar-plus, calendar-time, calendar-week, category, chart-bar, check, checklist, checks, checkup-list, chevron-down, chevron-left, chevron-right, circle-check, click, clipboard-heart, clipboard-list, clock, clock-exclamation, door-exit, dots-vertical, download, droplet-filled, edit, eye, eye-exclamation, file-certificate, file-text, first-aid-kit, folder-open, hand-click, hash, heart-rate-monitor, heartbeat, help, help-circle, history, home, id, inbox, layout-dashboard, lifebuoy, list-check, list-details, lock, lock-open, logout, map-pin, messages, notes, pencil, phone, pill, player-play-filled, plus, prescription, printer, progress, progress-check, refresh, repeat, report-medical, search, send, stethoscope, switch-horizontal, test-pipe, tool, transfer, urgent, user, user-check, user-exclamation, users, users-group, walk, wifi-off, writing-sign, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Normal | My work, Triage queue, Vital signs, Doctor's orders, Samples, Inpatients, Medication round, Ward round, Patients, Clinical documents, My workday, Tasks, Handover, Incidents, Team & roster, Reports, Help |
| Loading | Mon travail, File de triage, Signes vitaux, Prescriptions médicales, Prélèvements, Hospitalisés, Tournée des médicaments, Tour de salle, Patients, Documents cliniques, Ma journée, Tâches, Transmissions, Incidents, Équipe et planning, Rapports, Aide |
| Error | My work, Triage queue, Vital signs, Doctor's orders, Samples, Inpatients, Medication round, Ward round, Patients, Clinical documents, My workday, Tasks, Handover, Incidents, Team & roster, Reports, Help |
| Offline | Mon travail, File de triage, Signes vitaux, Prescriptions médicales, Prélèvements, Hospitalisés, Tournée des médicaments, Tour de salle, Patients, Documents cliniques, Ma journée, Tâches, Transmissions, Incidents, Équipe et planning, Rapports, Aide |
| Signed out | My work, Triage queue, Vital signs, Doctor's orders, Samples, Inpatients, Medication round, Ward round, Patients, Clinical documents, My workday, Tasks, Handover, Incidents, Team & roster, Reports, Help |
| Not allowed | Mon travail, File de triage, Signes vitaux, Prescriptions médicales, Prélèvements, Hospitalisés, Tournée des médicaments, Tour de salle, Patients, Documents cliniques, Ma journée, Tâches, Transmissions, Incidents, Équipe et planning, Rapports, Aide |

## Screens

### My work
- Heading: My work
- Roles: Normal, Error, Signed out
- Sections: Work queue · Waiting time at triage · Work still open · Warning score by inpatient · Doses by time due · Latest activity
- Table columns: Patient · Why · Since · Action · Time · What
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Triage next patient · Find patient · Resume · See readings · To triage · Medicines due · Vital signs due · Doctor's orders · Samples to collect · Inpatients · Tell doctor · Triage · All waiting patients · Marie T. · Paracetamol 1 g 10:45 · Overdue · Marie T. · Amoxicillin 500 mg 11:00 · Allergy stop · Samples to collect Marie T., Paul N., Alice F. · Handover 3 notes to accept · Tasks 4 open for me · Ward round 6 beds to check · Try again · Sign in
- Status labels: Urgent

### Triage queue
- Heading: Triage queue
- Roles: Normal, Error, Signed out
- Sections: File de travail · Attente au triage · Travail restant · Score d'alerte par hospitalisé · Doses par heure prévue · Activité récente · Waiting time, minutes · Arrivals
- Table columns: Patient · Motif · Depuis · Action · Heure · Quoi · Said at reception · Waiting · State · Sent to
- Inline fields: Chercher un patient · Search patient · Search this list
- Buttons: Verrouiller · FR · Notifications · Mon profil · Trier le patient suivant · Chercher un patient · Reprendre · Voir les mesures · À trier · Médicaments à donner · Signes vitaux à prendre · Prescriptions médicales · Prélèvements à faire · Hospitalisés · Prévenir le médecin · Trier · Tous les patients en attente · Marie T. · Paracetamol 1 g 10:45 · En retard · Marie T. · Amoxicillin 500 mg 11:00 · Bloqué : allergie · Prélèvements à faire Marie T., Paul N., Alice F. · Transmissions 3 notes à accepter · Tâches 4 à faire pour moi · Tour de salle 6 lits à contrôler · Lock screen · EN · My profile · Patient · Said at reception · Waiting · State · Sent to · Triage
- Status labels: Urgent · Awaiting triage

### Vital signs
- Heading: Vital signs
- Roles: Normal, Error, Signed out
- Sections: Readings · Warning score · Attente, minutes · Arrivées
- Table columns: Patient · Where · Due · State · Action · What · Dit à l'accueil · En attente · État · Orienté vers
- Inline fields: Search patient · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · All · Overdue · Due · Patient · Where · State · Record · What · Tell doctor · Verrouiller · FR · Notifications · Mon profil · Dit à l'accueil · En attente · État · Orienté vers · Trier
- Status labels: Overdue · Due · Doctor not told · Attend le triage

### Doctor's orders
- Heading: Doctor's orders
- Roles: Normal, Error, Signed out
- Sections: Mesures · Score d'alerte · Orders · Orders by doctor
- Table columns: Patient · Lieu · À faire · État · Action · Quoi · Order · Ordered by · State
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Notifications · Mon profil · Tous · En retard · À faire · Patient · Lieu · État · Saisir · Quoi · Prévenir le médecin · Lock screen · EN · My profile · All · Due · Repeats hourly · Order · Ordered by · State · Record round · Cannot do · Mark done · Give dose · Go to bedside
- Status labels: En retard · À faire · Médecin non informé · Repeats hourly · Due

### Samples
- Heading: Samples
- Roles: Normal, Error, Signed out
- Sections: Samples · Tubes needed · Prescriptions · Prescriptions par médecin
- Table columns: Patient · Tests · Tube · State · Action · Prescription · Prescrit par · État
- Inline fields: Search patient · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · All · Requested · Haemolysed: collect again · Patient · Tests · Tube · State · Collect · Collect again · Print dispatch list · Verrouiller · FR · Notifications · Mon profil · Tous · À faire · Chaque heure · Prescription · Prescrit par · État · Saisir le passage · Impossible · Marquer fait · Donner la dose · Aller au lit
- Status labels: Requested · Haemolysed: collect again · Chaque heure · À faire

### Inpatients
- Heading: Inpatients
- Roles: Normal, Error, Signed out
- Sections: Prélèvements · Tubes nécessaires · Care plans · Warning score · Checks still to do
- Table columns: Patient · Examens · Tube · État · Action · Ward and bed · In for · Warning score · Doctor's orders · Problem · Review · State
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Notifications · Mon profil · Tous · Demandé · Hémolysé : reprélever · Patient · Examens · Tube · État · Prélever · Reprélever · Imprimer le bordereau · Lock screen · EN · My profile · Report a death to the doctor · Ward round · All · 0 · 4 · No readings · Ward and bed · In for · Warning score · Doctor's orders · Open · Admission · Published · To review · Draft · Problem · Review · State · Open plan · Print handover sheet
- Status labels: Demandé · Hémolysé : reprélever · 4 · 0 · Published · To review · Draft

### Medication round
- Heading: Medication round
- Roles: Normal, Error, Signed out
- Sections: Doses today · Doses by time due
- Table columns: Ward and bed · Patient · Medicine · Amount · Due · State · Action
- Inline fields: Search patient · Search this list · Chercher un patient · Bracelet vérifié et au poignet · Service, sonnette et visites expliqués
- Buttons: Lock screen · EN · My profile · Start with the most urgent · All · Due · Too soon · Overdue · Allergy stop · Awaiting pharmacy · Ward and bed · Patient · Medicine · Amount · State · Give dose · Check · Print controlled register · Verrouiller · FR · Mon profil · Simuler une coupure · Tour de salle · Lit suivant · Évaluation d'admission · Transfert · Sortie · Transfusion · Avant le bloc · Fiche d'urgence · Enregistrer l'évaluation · Fermer · Signes vitaux · à faire · Chutes et escarres · Autre chose · Ajouter un contrôle · Médicaments · Corriger
- Status labels: Due · Too soon · Overdue · Allergy stop · Awaiting pharmacy · Score d'alerte 0 (08:00) · Signes vitaux à 12:00

### Ward round
- Heading: Ward round
- Roles: Normal, Error, Signed out
- Sections: Doses du jour · Doses par heure prévue · Checks still to do · Warning score
- Table columns: Service et lit · Patient · Médicament · Quantité · À faire · État · Action · Ward and bed · In for · To check today · Last entry
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Notifications · Mon profil · Commencer par le plus urgent · Tous · À faire · Trop tôt · En retard · Bloqué : allergie · Attente pharmacie · Service et lit · Patient · Médicament · Quantité · État · Donner la dose · Vérifier · Imprimer le registre des stupéfiants · Lock screen · EN · My profile · Use without connection · Ward and bed · In for · To check today · Last entry · See patient · Print round sheet
- Status labels: À faire · En retard · Bloqué : allergie · Attente pharmacie · Trop tôt · Vital signs · 10:00 overdue · Oxygen · 12:00 overdue · Drip line · 14:00 · Vital signs · 12:00 overdue · Wound care · 14:00 · Pain · 12:00 overdue · Blood sugar · 12:00 overdue · Vital signs · 09:00 overdue · Fluids · 14:00 · Pain · 10:30 overdue · Vital signs · 11:00 overdue · Blood sugar · 11:00 overdue

### Patients
- Heading: Patients
- Roles: Normal, Loading, Error, Offline, Signed out, Not allowed
- Table columns: Patient · Sex and age · Last visit · State · Action · Sexe et âge · Dernière visite · État
- Inline fields: Search patient · Search patient or MRN · Search this list · Chercher un patient · Nom du patient ou dossier · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Patient · Sex and age · Last visit · State · More · Previous · Next · Verrouiller · FR · Mon profil · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Sexe et âge · Dernière visite · État · Précédent · Suivant
- Status labels: Active · Actif

### Clinical documents
- Heading: Clinical documents
- Roles: Normal, Error, Signed out
- Sections: Documents this job prints
- Table columns: Patient · Sexe et âge · Dernière visite · État · Action · Number · Document · Date · State
- Inline fields: Chercher un patient · Nom du patient ou dossier · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Patient · Sexe et âge · Dernière visite · État · More · Précédent · Suivant · Lock screen · EN · My profile · New nursing note · New care plan · New transfer note · New discharge instructions · All · Draft · Signed · Number · Document · Date · State · Open
- Status labels: Actif · Draft · Signed

### My workday
- Heading: My workday · Friday 4 Dec
- Roles: Normal, Error, Signed out
- Sections: Work still open · Documents de ce poste
- Table columns: Patient · Sexe et âge · Dernière visite · État · Action · Numéro · Document · Date
- Inline fields: Search patient · Chercher un patient · Nom du patient ou dossier · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Back · Open · Ask for leave or a swap · Verrouiller · FR · Mon profil · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Patient · Sexe et âge · Dernière visite · État · More · Précédent · Suivant · Nouvelle note infirmière · Nouveau plan de soins · Nouvelle note de transfert · Nouvelles consignes de sortie · Tous · Brouillon · Signé · Numéro · Document · Date · Ouvrir
- Status labels: Actif · Signé · Brouillon

### Tasks
- Heading: Ma journée · Friday 4 Dec
- Roles: Normal, Error, Signed out
- Tabs: Assigned to me · To verify · I assigned · Completed · Missed
- Sections: Travail restant · Tasks by state · Tasks by person
- Table columns: Patient · Sexe et âge · Dernière visite · État · Action · Task · From / to · Due · State
- Inline fields: Chercher un patient · Nom du patient ou dossier · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Notifications · Mon profil · Retour · Ouvrir · Demander un congé ou un échange · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Patient · Sexe et âge · Dernière visite · État · More · Précédent · Suivant · Lock screen · EN · My profile · New task · Report incident · Assigned to me · To verify · I assigned · Completed · Missed · All · Assigned · Accepted · Task · From / to · Due · State · Accept · Cannot do · Done
- Status labels: Actif · Assigned · Accepted · Missed

### Handover
- Heading: Handover
- Roles: Normal, Error, Signed out
- Tabs: Mes tâches · À vérifier · Données par moi · Terminées · Manquées
- Sections: Night shift handover: notes to accept · Tâches par état · Tâches par personne
- Table columns: Patient · Note · From · State · Action · Number · Shift · To · Patients · Progress · Sexe et âge · Dernière visite · État · Tâche · De / à · À faire
- Inline fields: Search patient · Search this list · Chercher un patient · Nom du patient ou dossier · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Patient · Note · From · State · Accept · Send back · Print handover sheet · Send handover · Write handover · For me · Sent by me · History · Open · Verrouiller · FR · Mon profil · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Sexe et âge · Dernière visite · État · More · Précédent · Suivant · Notifications · Nouvelle tâche · Déclarer un incident · Mes tâches · À vérifier · Données par moi · Terminées · Manquées · Tous · Attribuée · Acceptées · Tâche · De / à · À faire · Fait · Impossible · Accepter
- Status labels: Waiting · 1 Unstable · 1 Watch · 1 Stable · Actif · Acceptées · Manquées · Attribuée

### Incidents
- Heading: Incidents
- Roles: Normal, Loading, Error, Offline, Signed out, Not allowed
- Sections: Tâches manquées par personne · Missed tasks by person
- Table columns: Tâche · Patient · Confiée à · Retard · Action · Numéro · Quoi · Lieu et moment · Dommage · Examen · Task · Given to · Late by · Number · What · Where and when · Harm · Review
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Déclarer un incident · Tâche · Patient · Confiée à · Retard · Ouvrir la tâche · Déclarer · Ouvrir · Déclarés par moi · Closed · Numéro · Quoi · Lieu et moment · Dommage · Examen · Lock screen · EN · My profile · Report incident · Task · Given to · Late by · Open task · Report · Open · Reported by me
- Status labels: 3 h 30 min · 2 h 30 min · Léger · Sans dommage · No harm

### Team & roster
- Heading: Team & roster
- Roles: Normal, Error, Signed out
- Sections: Staff listed, by area · Tâches manquées par personne
- Table columns: Staff · Area · Shift today · Phone · Action · Tâche · Patient · Confiée à · Retard · Numéro · Quoi · Lieu et moment · Dommage · Examen · Date · My shift · Cover by · State
- Inline fields: Search patient · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Staff · Area · Shift today · Phone · Assign task · Verrouiller · FR · Mon profil · Déclarer un incident · Tâche · Patient · Confiée à · Retard · Ouvrir la tâche · Déclarer · Ouvrir · Déclarés par moi · Closed · Ask for a swap
- Status labels: Morning 07–15 · 3 h 30 min · 2 h 30 min · Sans dommage

### Reports
- Heading: Équipe et planning
- Roles: Normal, Error, Signed out
- Tabs: Triage · Medicines · Ward · Orders and samples
- Sections: Personnel par zone · Tâches manquées par personne · Arrivals by state · Priority given · Waiting time, minutes · Arrivals by hour · Documents to preview and print
- Table columns: Date · Mon poste · Remplacé par · État · Tâche · Patient · Confiée à · Retard · Action · Numéro · Quoi · Lieu et moment · Dommage · Examen · Document · Paper · In platform
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Messages · En service · Planning de la semaine · Tout le personnel · Remplacements et échanges · Demander un échange · Déclarer un incident · Tâche · Patient · Confiée à · Retard · Ouvrir la tâche · Déclarer · Ouvrir · Déclarés par moi · Closed · Lock screen · EN · My profile · Print shift report · Export to Excel · Triage · Medicines · Ward · Orders and samples · Document · Paper · In platform · Preview · Previous · Next
- Status labels: En attente du chef de service · 3 h 30 min · 2 h 30 min · Sans dommage · Template · To be built

### Help
- Heading: Help
- Roles: Normal, Error, Signed out
- Tabs: Trier · Médicaments · Service · Prescriptions et prélèvements
- Sections: Tâches manquées par personne · Arrivées par état · Priorité donnée · Attente, minutes · Arrivées par heure · Documents à voir et imprimer
- Table columns: Tâche · Patient · Confiée à · Retard · Action · Numéro · Quoi · Lieu et moment · Dommage · Examen · Document · Papier · Dans la plateforme
- Inline fields: Search patient · Describe the problem · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Back · Triage the next patient · Collect and send a sample · Give a dose safely · Hand over at the end of a shift · Work without a connection · Send to support · Verrouiller · FR · Mon profil · Déclarer un incident · Tâche · Patient · Confiée à · Retard · Ouvrir la tâche · Déclarer · Ouvrir · Déclarés par moi · Closed · Imprimer le rapport de poste · Exporter vers Excel · Trier · Médicaments · Service · Prescriptions et prélèvements · Document · Papier · Dans la plateforme · Aperçu · Précédent · Suivant
- Status labels: 3 h 30 min · 2 h 30 min · Sans dommage · Modèle · À développer

### Triage queue › Help
- Heading: Help
- Roles: Normal
- Inline fields: Search patient · Describe the problem
- Buttons: Lock screen · EN · Notifications · My profile · Back · Triage the next patient · Collect and send a sample · Give a dose safely · Hand over at the end of a shift · Work without a connection · Send to support

### Vital signs › Vital signs › EN
- Heading: Vital signs › EN
- Roles: Normal
- Sections: Mesures · Score d'alerte
- Table columns: Patient · Lieu · À faire · État · Action · Quoi
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Tous · En retard · À faire · Patient · Lieu · État · Saisir · Quoi · Prévenir le médecin
- Status labels: En retard · À faire · Médecin non informé

### Doctor's orders › Doctor's orders › FR
- Heading: Doctor's orders › FR
- Roles: Normal
- Sections: Readings · Warning score
- Table columns: Patient · Where · Due · State · Action · What
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Overdue · Due · Patient · Where · State · Record · What · Tell doctor
- Status labels: Overdue · Due · Doctor not told

### Doctor's orders › Doctor's orders › Patient
- Heading: Doctor's orders › Patient
- Roles: Normal
- Sections: Orders · Orders by doctor
- Table columns: Patient · Order · Ordered by · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Due · Repeats hourly · Patient · Order · Ordered by · State · Record round · Cannot do · Mark done · Give dose · Go to bedside
- Status labels: Repeats hourly · Due

### Samples › Samples › Patient
- Heading: Samples › Patient
- Roles: Normal
- Sections: Prescriptions · Prescriptions par médecin
- Table columns: Patient · Prescription · Prescrit par · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Notifications · Mon profil · Tous · À faire · Chaque heure · Patient · Prescription · Prescrit par · État · Saisir le passage · Impossible · Marquer fait · Donner la dose · Aller au lit
- Status labels: Chaque heure · À faire

### Samples › Samples › Tube
- Heading: Samples › Tube
- Roles: Normal
- Sections: Samples · Tubes needed
- Table columns: Patient · Tests · Tube · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Requested · Haemolysed: collect again · Patient · Tests · Tube · State · Collect · Collect again · Print dispatch list
- Status labels: Requested · Haemolysed: collect again

### Medication round › Medication round › EN
- Heading: Medication round › EN
- Roles: Normal
- Sections: Doses du jour · Doses par heure prévue
- Table columns: Service et lit · Patient · Médicament · Quantité · À faire · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Commencer par le plus urgent · Tous · À faire · Trop tôt · En retard · Bloqué : allergie · Attente pharmacie · Service et lit · Patient · Médicament · Quantité · État · Donner la dose · Vérifier · Imprimer le registre des stupéfiants
- Status labels: À faire · En retard · Bloqué : allergie · Attente pharmacie · Trop tôt

### Ward round › Ward round › FR
- Heading: Ward round › FR
- Roles: Normal
- Sections: Doses today · Doses by time due
- Table columns: Ward and bed · Patient · Medicine · Amount · Due · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Start with the most urgent · All · Due · Too soon · Overdue · Allergy stop · Awaiting pharmacy · Ward and bed · Patient · Medicine · Amount · State · Give dose · Check · Print controlled register
- Status labels: Due · Overdue · Allergy stop · Awaiting pharmacy · Too soon

### Patients › Patients › EN
- Heading: Patients › EN
- Roles: Normal
- Table columns: Patient · Sexe et âge · Dernière visite · État · Action
- Inline fields: Chercher un patient · Nom du patient ou dossier · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Patient · Sexe et âge · Dernière visite · État · More · Précédent · Suivant
- Status labels: Actif

### Clinical documents › Clinical documents › FR
- Heading: Clinical documents › FR
- Roles: Normal
- Table columns: Patient · Sex and age · Last visit · State · Action
- Inline fields: Search patient · Search patient or MRN · Search this list
- Buttons: Lock screen · EN · My profile · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Patient · Sex and age · Last visit · State · More · Previous · Next
- Status labels: Active

### My workday › Ma journée · Friday #Dec
- Heading: Ma journée · Friday 4 Dec
- Roles: Normal
- Sections: Travail restant
- Inline fields: Chercher un patient
- Buttons: Verrouiller · FR · Mon profil · Retour · Ouvrir · Demander un congé ou un échange

### Tasks › My workday · Friday #Dec
- Heading: My workday · Friday 4 Dec
- Roles: Normal
- Sections: Work still open
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Back · Open · Ask for leave or a swap

### Handover › Transmissions
- Heading: Transmissions
- Roles: Normal
- Sections: Transmission de nuit : notes à accepter
- Table columns: Patient · Note · De · État · Action · Numéro · Équipe · À · Patients · Avancement
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Patient · Note · De · État · Accepter · Renvoyer · Imprimer la fiche de transmission · Envoyer la transmission · Écrire la transmission · Pour moi · Sent by me · History · Ouvrir
- Status labels: En attente · 1 Watch

### Incidents › Incidents
- Heading: Incidents
- Roles: Normal
- Sections: Missed tasks by person
- Table columns: Task · Patient · Given to · Late by · Action · Number · What · Where and when · Harm · Review
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · Task · Patient · Given to · Late by · Open task · Report · Open · Reported by me · Closed
- Status labels: 3 h 30 min · 2 h 30 min · No harm

### Team & roster › Équipe et planning
- Heading: Équipe et planning
- Roles: Normal
- Sections: Personnel par zone
- Table columns: Date · My shift · Cover by · État
- Inline fields: Chercher un patient
- Buttons: Verrouiller · FR · Mon profil · Messages · En service · Planning de la semaine · All staff · Cover & swaps · Ask for a swap

### Team & roster › Équipe et planning (2)
- Heading: Équipe et planning
- Roles: Normal
- Sections: Personnel par zone
- Table columns: Personnel · Zone · Poste du jour · Téléphone · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Messages · En service · Planning de la semaine · All staff · Cover & swaps · Personnel · Zone · Poste du jour · Téléphone · Confier une tâche
- Status labels: Morning 07–15 · Off · Afternoon 15–23 · Leave

### Team & roster › Team & roster
- Heading: Team & roster
- Roles: Normal
- Sections: Staff listed, by area
- Table columns: Date · My shift · Cover by · State
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Ask for a swap

### Reports › Team & roster
- Heading: Team & roster
- Roles: Normal
- Sections: Staff listed, by area
- Table columns: Date · My shift · Cover by · State
- Inline fields: Search patient · sd · ss · sc
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Ask for a swap

### Help › Aide
- Heading: Aide
- Roles: Normal
- Inline fields: Chercher un patient · Décrivez le problème
- Buttons: Verrouiller · FR · Mon profil · Retour · Trier le patient suivant · Prélever et envoyer un échantillon · Donner une dose en sécurité · Transmettre en fin de poste · Travailler sans connexion · Envoyer au support

### Mon travail
- Heading: Mon travail
- Roles: Loading, Offline, Not allowed
- Sections: File de travail · Attente au triage · Travail restant · Score d'alerte par hospitalisé · Doses par heure prévue · Activité récente
- Table columns: Patient · Motif · Depuis · Action · Heure · Quoi
- Inline fields: Chercher un patient
- Buttons: Verrouiller · FR · Mon profil · Trier le patient suivant · Chercher un patient · Reprendre · Voir les mesures · À trier · Médicaments à donner · Signes vitaux à prendre · Prescriptions médicales · Prélèvements à faire · Hospitalisés · Prévenir le médecin · Trier · Tous les patients en attente · Marie T. · Paracetamol 1 g 10:45 · En retard · Marie T. · Amoxicillin 500 mg 11:00 · Bloqué : allergie · Prélèvements à faire Marie T., Paul N., Alice F. · Transmissions 3 notes à accepter · Tâches 4 à faire pour moi · Tour de salle 6 lits à contrôler
- Status labels: Urgent

### File de triage
- Heading: File de triage
- Roles: Loading, Offline, Not allowed
- Sections: Work queue · Waiting time at triage · Work still open · Warning score by inpatient · Doses by time due · Latest activity · Attente, minutes · Arrivées
- Table columns: Patient · Why · Since · Action · Time · What · Dit à l'accueil · En attente · État · Orienté vers
- Inline fields: Search patient · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · Notifications · My profile · Triage next patient · Find patient · Resume · See readings · To triage · Medicines due · Vital signs due · Doctor's orders · Samples to collect · Inpatients · Tell doctor · Triage · All waiting patients · Marie T. · Paracetamol 1 g 10:45 · Overdue · Marie T. · Amoxicillin 500 mg 11:00 · Allergy stop · Samples to collect Marie T., Paul N., Alice F. · Handover 3 notes to accept · Tasks 4 open for me · Ward round 6 beds to check · Verrouiller · FR · Mon profil · Patient · Dit à l'accueil · En attente · État · Orienté vers · Trier
- Status labels: Urgent · Attend le triage

### Signes vitaux
- Heading: Signes vitaux
- Roles: Loading, Offline, Not allowed
- Sections: Mesures · Score d'alerte · Waiting time, minutes · Arrivals
- Table columns: Patient · Lieu · À faire · État · Action · Quoi · Said at reception · Waiting · State · Sent to
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Tous · En retard · À faire · Patient · Lieu · État · Saisir · Quoi · Prévenir le médecin · Lock screen · EN · Notifications · My profile · Said at reception · Waiting · State · Sent to · Triage
- Status labels: En retard · À faire · Médecin non informé · Awaiting triage

### Prescriptions médicales
- Heading: Prescriptions médicales
- Roles: Loading, Offline, Not allowed
- Sections: Readings · Warning score · Prescriptions · Prescriptions par médecin
- Table columns: Patient · Where · Due · State · Action · What · Prescription · Prescrit par · État
- Inline fields: Search patient · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · Notifications · My profile · All · Overdue · Due · Patient · Where · State · Record · What · Tell doctor · Verrouiller · FR · Mon profil · Tous · À faire · Chaque heure · Prescription · Prescrit par · État · Saisir le passage · Impossible · Marquer fait · Donner la dose · Aller au lit
- Status labels: Due · Overdue · Doctor not told · Chaque heure · À faire

### Prélèvements
- Heading: Prélèvements
- Roles: Loading, Offline, Not allowed
- Sections: Prélèvements · Tubes nécessaires · Orders · Orders by doctor
- Table columns: Patient · Examens · Tube · État · Action · Order · Ordered by · State
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Tous · Demandé · Hémolysé : reprélever · Patient · Examens · Tube · État · Prélever · Reprélever · Imprimer le bordereau · Lock screen · EN · Notifications · My profile · All · Due · Repeats hourly · Order · Ordered by · State · Record round · Cannot do · Mark done · Give dose · Go to bedside
- Status labels: Demandé · Hémolysé : reprélever · Repeats hourly · Due

### Hospitalisés
- Heading: Hospitalisés
- Roles: Loading, Offline, Not allowed
- Sections: Samples · Tubes needed · Plans de soins · Score d'alerte · Contrôles restants
- Table columns: Patient · Tests · Tube · State · Action · Service et lit · Motif · Score d'alerte · Prescriptions médicales · Problème · Examen · État
- Inline fields: Search patient · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · Notifications · My profile · All · Requested · Haemolysed: collect again · Patient · Tests · Tube · State · Collect · Collect again · Print dispatch list · Verrouiller · FR · Mon profil · Report a death to the doctor · Tour de salle · Tous · 0 · 4 · Aucune mesure · Service et lit · Motif · Score d'alerte · Prescriptions médicales · Ouvrir · Admission · Publié · À relire · Brouillon · Problème · Examen · État · Ouvrir le plan · Imprimer la fiche de transmission
- Status labels: Requested · Haemolysed: collect again · 4 · 0 · Publié · À relire · Brouillon

### Tournée des médicaments
- Heading: Tournée des médicaments
- Roles: Loading, Offline, Not allowed
- Sections: Doses du jour · Doses par heure prévue
- Table columns: Service et lit · Patient · Médicament · Quantité · À faire · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Name band checked and on the wrist · Ward, call bell and visiting explained
- Buttons: Verrouiller · FR · Mon profil · Commencer par le plus urgent · Tous · À faire · Trop tôt · En retard · Bloqué : allergie · Attente pharmacie · Service et lit · Patient · Médicament · Quantité · État · Donner la dose · Vérifier · Imprimer le registre des stupéfiants · Lock screen · EN · My profile · Use without connection · Ward round · Next bed · Admission assessment · Transfer · Discharge · Blood transfusion · Before theatre · Emergency record · Save assessment · Close · Vital signs · due · Falls and bedsores · Something else · Add a check · Medicines · Correct
- Status labels: À faire · En retard · Bloqué : allergie · Attente pharmacie · Trop tôt · Warning score 0 (08:00) · Vital signs due 12:00 · Allergy: No known allergy

### Tour de salle
- Heading: Tour de salle
- Roles: Loading, Offline, Not allowed
- Sections: Doses today · Doses by time due · Contrôles restants · Score d'alerte
- Table columns: Ward and bed · Patient · Medicine · Amount · Due · State · Action · Service et lit · Motif · À contrôler · Dernière saisie
- Inline fields: Search patient · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · Notifications · My profile · Start with the most urgent · All · Due · Too soon · Overdue · Allergy stop · Awaiting pharmacy · Ward and bed · Patient · Medicine · Amount · State · Give dose · Check · Print controlled register · Verrouiller · FR · Mon profil · Simuler une coupure · Service et lit · Motif · À contrôler · Dernière saisie · Voir le patient · Imprimer la feuille de tour
- Status labels: Due · Too soon · Awaiting pharmacy · Overdue · Allergy stop · Signes vitaux · 10:00 overdue · Oxygène · 12:00 overdue · Perfusion · 14:00 · Signes vitaux · 12:00 overdue · Soins de plaie · 14:00 · Douleur · 12:00 overdue · Glycémie · 12:00 overdue · Signes vitaux · 09:00 overdue · Liquides · 14:00 · Douleur · 10:30 overdue · Signes vitaux · 11:00 overdue · Glycémie · 11:00 overdue

### Documents cliniques
- Heading: Documents cliniques
- Roles: Loading, Offline, Not allowed
- Sections: Documents de ce poste
- Table columns: Patient · Sex and age · Last visit · State · Action · Numéro · Document · Date · État
- Inline fields: Search patient · Search patient or MRN · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Patient · Sex and age · Last visit · State · More · Previous · Next · Verrouiller · FR · Mon profil · Nouvelle note infirmière · Nouveau plan de soins · Nouvelle note de transfert · Nouvelles consignes de sortie · Tous · Brouillon · Signé · Numéro · Document · Date · État · Ouvrir
- Status labels: Active · Signé · Brouillon

### Ma journée
- Heading: Ma journée · Friday 4 Dec
- Roles: Loading, Offline, Not allowed
- Sections: Travail restant · Documents this job prints
- Table columns: Patient · Sex and age · Last visit · State · Action · Number · Document · Date
- Inline fields: Chercher un patient · Search patient · Search patient or MRN · Search this list
- Buttons: Verrouiller · FR · Mon profil · Retour · Ouvrir · Demander un congé ou un échange · Lock screen · EN · My profile · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Patient · Sex and age · Last visit · State · More · Previous · Next · New nursing note · New care plan · New transfer note · New discharge instructions · All · Draft · Signed · Number · Document · Date · Open
- Status labels: Active · Signed · Draft

### Tâches
- Heading: My workday · Friday 4 Dec
- Roles: Loading, Offline, Not allowed
- Tabs: Mes tâches · À vérifier · Données par moi · Terminées · Manquées
- Sections: Work still open · Tâches par état · Tâches par personne
- Table columns: Patient · Sex and age · Last visit · State · Action · Tâche · De / à · À faire · État
- Inline fields: Search patient · Search patient or MRN · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · Notifications · My profile · Back · Open · Ask for leave or a swap · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Patient · Sex and age · Last visit · State · More · Previous · Next · Verrouiller · FR · Mon profil · Nouvelle tâche · Déclarer un incident · Mes tâches · À vérifier · Données par moi · Terminées · Manquées · Tous · Attribuée · Acceptées · Tâche · De / à · À faire · État · Fait · Impossible · Accepter
- Status labels: Active · Acceptées · Manquées · Attribuée

### Transmissions
- Heading: Transmissions
- Roles: Loading, Offline, Not allowed
- Tabs: Assigned to me · To verify · I assigned · Completed · Missed
- Sections: Transmission de nuit : notes à accepter · Tasks by state · Tasks by person
- Table columns: Patient · Note · De · État · Action · Numéro · Équipe · À · Patients · Avancement · Sex and age · Last visit · State · Task · From / to · Due
- Inline fields: Chercher un patient · Chercher dans la liste · Search patient · Search patient or MRN · Search this list
- Buttons: Verrouiller · FR · Mon profil · Patient · Note · De · État · Accepter · Renvoyer · Imprimer la fiche de transmission · Envoyer la transmission · Écrire la transmission · Pour moi · Sent by me · History · Ouvrir · Lock screen · EN · My profile · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Sex and age · Last visit · State · More · Previous · Next · Notifications · New task · Report incident · Assigned to me · To verify · I assigned · Completed · Missed · All · Assigned · Accepted · Task · From / to · Due · Accept · Cannot do · Done
- Status labels: En attente · 1 Watch · Active · Assigned · Missed · Accepted

### Équipe et planning
- Heading: Équipe et planning
- Roles: Loading, Offline, Not allowed
- Sections: Personnel par zone · Missed tasks by person
- Table columns: Date · My shift · Cover by · État · Task · Patient · Given to · Late by · Action · Number · What · Where and when · Harm · Review
- Inline fields: Chercher un patient · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Messages · En service · Planning de la semaine · All staff · Cover & swaps · Ask for a swap · Lock screen · EN · My profile · Report incident · Task · Patient · Given to · Late by · Open task · Report · Open · Reported by me · Closed
- Status labels: 3 h 30 min · 2 h 30 min · No harm

### Rapports
- Heading: Team & roster
- Roles: Loading, Offline, Not allowed
- Tabs: Trier · Médicaments · Service · Prescriptions et prélèvements
- Sections: Staff listed, by area · Missed tasks by person · Arrivées par état · Priorité donnée · Attente, minutes · Arrivées par heure · Documents à voir et imprimer
- Table columns: Date · My shift · Cover by · State · Task · Patient · Given to · Late by · Action · Number · What · Where and when · Harm · Review · Document · Papier · Dans la plateforme
- Inline fields: Search patient · sd · ss · sc · Search this list · Chercher un patient · Chercher dans la liste
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Ask for a swap · Report incident · Task · Patient · Given to · Late by · Open task · Report · Open · Reported by me · Closed · Verrouiller · FR · Mon profil · Imprimer le rapport de poste · Exporter vers Excel · Trier · Médicaments · Service · Prescriptions et prélèvements · Document · Papier · Dans la plateforme · Aperçu · Précédent · Suivant
- Status labels: 3 h 30 min · 2 h 30 min · No harm · À développer · Modèle

### Aide
- Heading: Aide
- Roles: Loading, Offline, Not allowed
- Tabs: Triage · Medicines · Ward · Orders and samples
- Sections: Missed tasks by person · Arrivals by state · Priority given · Waiting time, minutes · Arrivals by hour · Documents to preview and print
- Table columns: Task · Patient · Given to · Late by · Action · Number · What · Where and when · Harm · Review · Document · Paper · In platform
- Inline fields: Chercher un patient · Décrivez le problème · Search patient · Search this list
- Buttons: Verrouiller · FR · Mon profil · Retour · Trier le patient suivant · Prélever et envoyer un échantillon · Donner une dose en sécurité · Transmettre en fin de poste · Travailler sans connexion · Envoyer au support · Lock screen · EN · My profile · Report incident · Task · Patient · Given to · Late by · Open task · Report · Open · Reported by me · Closed · Print shift report · Export to Excel · Triage · Medicines · Ward · Orders and samples · Document · Paper · In platform · Preview · Previous · Next
- Status labels: 3 h 30 min · 2 h 30 min · No harm · Template · To be built

### File de triage › Aide
- Heading: Aide
- Roles: Loading
- Inline fields: Chercher un patient · Décrivez le problème
- Buttons: Verrouiller · FR · Notifications · Mon profil · Retour · Trier le patient suivant · Prélever et envoyer un échantillon · Donner une dose en sécurité · Transmettre en fin de poste · Travailler sans connexion · Envoyer au support

### Signes vitaux › Signes vitaux › FR
- Heading: Signes vitaux › FR
- Roles: Loading
- Sections: Readings · Warning score
- Table columns: Patient · Where · Due · State · Action · What
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Overdue · Due · Patient · Where · State · Record · What · Tell doctor
- Status labels: Due · Overdue · Doctor not told

### Prescriptions médicales › Prescriptions médicales › EN
- Heading: Prescriptions médicales › EN
- Roles: Loading
- Sections: Mesures · Score d'alerte
- Table columns: Patient · Lieu · À faire · État · Action · Quoi
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Tous · En retard · À faire · Patient · Lieu · État · Saisir · Quoi · Prévenir le médecin
- Status labels: À faire · En retard · Médecin non informé

### Prescriptions médicales › Prescriptions médicales › Patient
- Heading: Prescriptions médicales › Patient
- Roles: Loading
- Sections: Prescriptions · Prescriptions par médecin
- Table columns: Patient · Prescription · Prescrit par · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Tous · À faire · Chaque heure · Patient · Prescription · Prescrit par · État · Saisir le passage · Impossible · Marquer fait · Donner la dose · Aller au lit
- Status labels: Chaque heure · À faire

### Prélèvements › Prélèvements › Patient
- Heading: Prélèvements › Patient
- Roles: Loading
- Sections: Orders · Orders by doctor
- Table columns: Patient · Order · Ordered by · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · Notifications · My profile · All · Due · Repeats hourly · Patient · Order · Ordered by · State · Record round · Cannot do · Mark done · Give dose · Go to bedside
- Status labels: Repeats hourly · Due

### Prélèvements › Prélèvements › Tube
- Heading: Prélèvements › Tube
- Roles: Loading
- Sections: Prélèvements · Tubes nécessaires
- Table columns: Patient · Examens · Tube · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Tous · Demandé · Hémolysé : reprélever · Patient · Examens · Tube · État · Prélever · Reprélever · Imprimer le bordereau
- Status labels: Demandé · Hémolysé : reprélever

### Tournée des médicaments › Tournée des médicaments › FR
- Heading: Tournée des médicaments › FR
- Roles: Loading
- Sections: Doses today · Doses by time due
- Table columns: Ward and bed · Patient · Medicine · Amount · Due · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Start with the most urgent · All · Due · Too soon · Overdue · Allergy stop · Awaiting pharmacy · Ward and bed · Patient · Medicine · Amount · State · Give dose · Check · Print controlled register
- Status labels: Due · Too soon · Awaiting pharmacy · Overdue · Allergy stop

### Tour de salle › Tour de salle › EN
- Heading: Tour de salle › EN
- Roles: Loading
- Sections: Doses du jour · Doses par heure prévue
- Table columns: Service et lit · Patient · Médicament · Quantité · À faire · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Commencer par le plus urgent · Tous · À faire · Trop tôt · En retard · Bloqué : allergie · Attente pharmacie · Service et lit · Patient · Médicament · Quantité · État · Donner la dose · Vérifier · Imprimer le registre des stupéfiants
- Status labels: À faire · Trop tôt · Attente pharmacie · En retard · Bloqué : allergie

### Patients › Patients › FR
- Heading: Patients › FR
- Roles: Loading
- Table columns: Patient · Sex and age · Last visit · State · Action
- Inline fields: Search patient · Nom du patient ou dossier · Search this list
- Buttons: Lock screen · EN · My profile · Consent · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · Patient · Sex and age · Last visit · State · More · Previous · Next
- Status labels: Active

### Documents cliniques › Documents cliniques › EN
- Heading: Documents cliniques › EN
- Roles: Loading
- Table columns: Patient · Sexe et âge · Dernière visite · État · Action
- Inline fields: Chercher un patient · Nom du patient ou dossier · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Consentement · Dossier médical · Accès d'urgence · Aujourd'hui, 4 déc. · Recherche de patient · Identité du patient · Ouvrir le dossier · Patient · Sexe et âge · Dernière visite · État · More · Précédent · Suivant
- Status labels: Actif

### Ma journée › My workday · Friday #Dec
- Heading: My workday · Friday 4 Dec
- Roles: Loading
- Sections: Work still open
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Back · Open · Ask for leave or a swap

### Tâches › Ma journée · Friday #Dec
- Heading: Ma journée · Friday 4 Dec
- Roles: Loading
- Sections: Travail restant
- Inline fields: Chercher un patient
- Buttons: Verrouiller · FR · Mon profil · Retour · Ouvrir · Demander un congé ou un échange

### Transmissions › Handover
- Heading: Handover
- Roles: Loading
- Sections: Night shift handover: notes to accept
- Table columns: Patient · Note · From · State · Action · Number · Shift · To · Patients · Progress
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Patient · Note · From · State · Accept · Send back · Print handover sheet · Send handover · Write handover · For me · Sent by me · History · Open
- Status labels: Waiting · 1 Watch

### Incidents › Incidents (2)
- Heading: Incidents
- Roles: Loading
- Sections: Tâches manquées par personne
- Table columns: Tâche · Patient · Confiée à · Retard · Action · Numéro · Quoi · Lieu et moment · Dommage · Examen
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Déclarer un incident · Tâche · Patient · Confiée à · Retard · Ouvrir la tâche · Déclarer · Ouvrir · Déclarés par moi · Closed
- Status labels: 3 h 30 min · 2 h 30 min · Sans dommage

### Équipe et planning › Team & roster
- Heading: Team & roster
- Roles: Loading
- Sections: Staff listed, by area
- Table columns: Date · My shift · Cover by · State
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Ask for a swap

### Équipe et planning › Team & roster (2)
- Heading: Team & roster
- Roles: Loading
- Sections: Staff listed, by area
- Table columns: Staff · Area · Shift today · Phone · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Staff · Area · Shift today · Phone · Assign task
- Status labels: Morning 07–15 · Off · Afternoon 15–23 · Leave

### Équipe et planning › Équipe et planning
- Heading: Équipe et planning
- Roles: Loading
- Sections: Personnel par zone
- Table columns: Date · My shift · Cover by · État
- Inline fields: Chercher un patient
- Buttons: Verrouiller · FR · Mon profil · Messages · En service · Planning de la semaine · All staff · Cover & swaps · Ask for a swap

### Aide › Help
- Heading: Help
- Roles: Loading
- Inline fields: Search patient · Describe the problem
- Buttons: Lock screen · EN · My profile · Back · Triage the next patient · Collect and send a sample · Give a dose safely · Hand over at the end of a shift · Work without a connection · Send to support

### Vital signs › Incidents
- Heading: Incidents
- Roles: Error
- Sections: Missed tasks by person
- Table columns: Task · Patient · Given to · Late by · Action · Number · What · Where and when · Harm · Review
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · Task · Patient · Given to · Late by · Open task · Report · Open · Reported by me · Closed
- Status labels: 3 h 30 min · 2 h 30 min · No harm

### Doctor's orders › Doctor's orders › EN
- Heading: Doctor's orders › EN
- Roles: Error
- Sections: Prescriptions · Prescriptions par médecin
- Table columns: Patient · Prescription · Prescrit par · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Tous · À faire · Chaque heure · Patient · Prescription · Prescrit par · État · Saisir le passage · Impossible · Marquer fait · Donner la dose · Aller au lit
- Status labels: Chaque heure · À faire

### Samples › Samples › FR
- Heading: Samples › FR
- Roles: Error
- Sections: Ordonnances · Orders by doctor
- Table columns: Patient · Ordonnance · Ordered by · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Due · Repeats hourly · Patient · Ordonnance · Ordered by · State · Record round · Cannot do · Mark done · Give dose · Go to bedside
- Status labels: Repeats hourly · Due

### Inpatients › Inpatients › EN
- Heading: Inpatients › EN
- Roles: Error
- Sections: Plans de soins · Score d'alerte · Contrôles restants
- Table columns: Service et lit · Patient · Motif · Score d'alerte · Prescriptions médicales · Action · Problème · Examen · État
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Report a death to the doctor · Tour de salle · Tous · 0 · 4 · Aucune mesure · Service et lit · Patient · Motif · Score d'alerte · Prescriptions médicales · Ouvrir · Admission · Publié · À relire · Brouillon · Problème · Examen · État · Ouvrir le plan · Imprimer la fiche de transmission
- Status labels: 4 · 0 · Publié · À relire · Brouillon

### Inpatients › Inpatients › Admission
- Heading: Inpatients › Admission
- Roles: Error
- Inline fields: Chercher un patient · Bracelet vérifié et au poignet · Service, sonnette et visites expliqués
- Buttons: Verrouiller · FR · Mon profil · Simuler une coupure · Tour de salle · Lit suivant · Évaluation d'admission · Transfert · Sortie · Transfusion · Avant le bloc · Fiche d'urgence · Enregistrer l'évaluation · Fermer · Signes vitaux · à faire · Chutes et escarres · Autre chose · Ajouter un contrôle · Médicaments · Corriger
- Status labels: Score d'alerte 0 (08:00) · Signes vitaux à 12:00

### Medication round › Medication round › FR
- Heading: Medication round › FR
- Roles: Error
- Inline fields: Search patient · Name band checked and on the wrist · Ward, call bell and visiting explained
- Buttons: Lock screen · EN · My profile · Use without connection · Ward round · Next bed · Admission assessment · Transfer · Discharge · Blood transfusion · Before theatre · Emergency record · Save assessment · Close · Vital signs · due · Falls and bedsores · Something else · Add a check · Medicines · Correct
- Status labels: Warning score 0 (08:00) · Vital signs due 12:00 · Allergy: No known allergy

### Ward round › Ward round › EN
- Heading: Ward round › EN
- Roles: Error
- Sections: Contrôles restants · Score d'alerte
- Table columns: Service et lit · Patient · Motif · À contrôler · Dernière saisie · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Simuler une coupure · Service et lit · Patient · Motif · À contrôler · Dernière saisie · Voir le patient · Imprimer la feuille de tour
- Status labels: Signes vitaux · 10:00 overdue · Oxygène · 12:00 overdue · Perfusion · 14:00 · Signes vitaux · 12:00 overdue · Soins de plaie · 14:00 · Douleur · 12:00 overdue · Glycémie · 12:00 overdue · Signes vitaux · 09:00 overdue · Liquides · 14:00 · Douleur · 10:30 overdue · Signes vitaux · 11:00 overdue · Glycémie · 11:00 overdue

### Signes vitaux › Incidents
- Heading: Incidents
- Roles: Offline
- Sections: Tâches manquées par personne
- Table columns: Tâche · Patient · Confiée à · Retard · Action · Numéro · Quoi · Lieu et moment · Dommage · Examen
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Déclarer un incident · Tâche · Patient · Confiée à · Retard · Ouvrir la tâche · Déclarer · Ouvrir · Déclarés par moi · Closed
- Status labels: 3 h 30 min · 2 h 30 min · Sans dommage

### Prescriptions médicales › Prescriptions médicales › FR
- Heading: Prescriptions médicales › FR
- Roles: Offline
- Sections: Orders · Orders by doctor
- Table columns: Patient · Order · Ordered by · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Due · Repeats hourly · Patient · Order · Ordered by · State · Record round · Cannot do · Mark done · Give dose · Go to bedside
- Status labels: Repeats hourly · Due

### Prélèvements › Prélèvements › EN
- Heading: Prélèvements › EN
- Roles: Offline
- Sections: Prescriptions · Prescriptions par médecin
- Table columns: Patient · Prescription · Prescrit par · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Tous · À faire · Chaque heure · Patient · Prescription · Prescrit par · État · Saisir le passage · Impossible · Marquer fait · Donner la dose · Aller au lit
- Status labels: Chaque heure · À faire

### Hospitalisés › Hospitalisés › FR
- Heading: Hospitalisés › FR
- Roles: Offline
- Sections: Care plans · Warning score · Checks still to do
- Table columns: Ward and bed · Patient · In for · Warning score · Doctor's orders · Action · Problem · Review · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Report a death to the doctor · Ward round · All · 0 · 4 · No readings · Ward and bed · Patient · In for · Warning score · Doctor's orders · Open · Admission · Published · To review · Draft · Problem · Review · State · Open plan · Print handover sheet
- Status labels: 4 · 0 · Published · To review · Draft

### Hospitalisés › Hospitalisés › Admission
- Heading: Hospitalisés › Admission
- Roles: Offline
- Inline fields: Search patient · Name band checked and on the wrist · Ward, call bell and visiting explained
- Buttons: Lock screen · EN · My profile · Use without connection · Ward round · Next bed · Admission assessment · Transfer · Discharge · Blood transfusion · Before theatre · Emergency record · Save assessment · Close · Vital signs · due · Falls and bedsores · Something else · Add a check · Medicines · Correct
- Status labels: Warning score 0 (08:00) · Vital signs due 12:00 · Allergy: No known allergy

### Tournée des médicaments › Tournée des médicaments › EN
- Heading: Tournée des médicaments › EN
- Roles: Offline
- Inline fields: Chercher un patient · Bracelet vérifié et au poignet · Service, sonnette et visites expliqués
- Buttons: Verrouiller · FR · Mon profil · Simuler une coupure · Tour de salle · Lit suivant · Évaluation d'admission · Transfert · Sortie · Transfusion · Avant le bloc · Fiche d'urgence · Enregistrer l'évaluation · Fermer · Signes vitaux · à faire · Chutes et escarres · Autre chose · Ajouter un contrôle · Médicaments · Corriger
- Status labels: Score d'alerte 0 (08:00) · Signes vitaux à 12:00

### Tour de salle › Tour de salle › FR
- Heading: Tour de salle › FR
- Roles: Offline
- Sections: Checks still to do · Warning score
- Table columns: Ward and bed · Patient · In for · To check today · Last entry · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Use without connection · Ward and bed · Patient · In for · To check today · Last entry · See patient · Print round sheet
- Status labels: Vital signs · 10:00 overdue · Oxygen · 12:00 overdue · Drip line · 14:00 · Vital signs · 12:00 overdue · Wound care · 14:00 · Pain · 12:00 overdue · Blood sugar · 12:00 overdue · Vital signs · 09:00 overdue · Fluids · 14:00 · Pain · 10:30 overdue · Vital signs · 11:00 overdue · Blood sugar · 11:00 overdue

### Clinical documents › Documents cliniques
- Heading: Documents cliniques
- Roles: Signed out
- Sections: Documents de ce poste
- Table columns: Numéro · Document · Patient · Date · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Nouvelle note infirmière · Nouveau plan de soins · Nouvelle note de transfert · Nouvelles consignes de sortie · Tous · Brouillon · Signé · Numéro · Document · Patient · Date · État · Ouvrir
- Status labels: Signé · Brouillon

### My workday › Clinical documents
- Heading: Clinical documents
- Roles: Signed out
- Sections: Documents this job prints
- Table columns: Number · Document · Patient · Date · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New nursing note · New care plan · New transfer note · New discharge instructions · All · Draft · Signed · Number · Document · Patient · Date · State · Open
- Status labels: Signed · Draft

### Tasks › Tâches
- Heading: Tâches
- Roles: Signed out
- Tabs: Mes tâches · À vérifier · Données par moi · Terminées · Manquées
- Sections: Tâches par état · Tâches par personne
- Table columns: Patient · Tâche · De / à · À faire · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Nouvelle tâche · Déclarer un incident · Mes tâches · À vérifier · Données par moi · Terminées · Manquées · Tous · Attribuée · Acceptées · Patient · Tâche · De / à · À faire · État · Fait · Impossible · Accepter · Notifications
- Status labels: Acceptées · Manquées · Attribuée

### Reports › Rapports
- Heading: Rapports
- Roles: Signed out
- Tabs: Trier · Médicaments · Service · Prescriptions et prélèvements
- Sections: Arrivées par état · Priorité donnée · Attente, minutes · Arrivées par heure · Documents à voir et imprimer
- Table columns: Document · Papier · Dans la plateforme · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Imprimer le rapport de poste · Exporter vers Excel · Trier · Médicaments · Service · Prescriptions et prélèvements · Document · Papier · Dans la plateforme · Aperçu · Précédent · Suivant
- Status labels: À développer · Modèle

### Help › Reports
- Heading: Reports
- Roles: Signed out
- Tabs: Triage · Medicines · Ward · Orders and samples
- Sections: Arrivals by state · Priority given · Waiting time, minutes · Arrivals by hour · Documents to preview and print
- Table columns: Document · Paper · In platform · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Print shift report · Export to Excel · Triage · Medicines · Ward · Orders and samples · Document · Paper · In platform · Preview · Previous · Next
- Status labels: To be built · Template

### Tasks › Tasks
- Heading: Tasks
- Roles: Signed out
- Tabs: Assigned to me · To verify · I assigned · Completed · Missed
- Sections: Tasks by state · Tasks by person
- Table columns: Patient · Task · From / to · Due · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New task · Report incident · Assigned to me · To verify · I assigned · Completed · Missed · All · Assigned · Accepted · Patient · Task · From / to · Due · State · Done · Cannot do · Accept
- Status labels: Accepted · Missed · Assigned

### Documents cliniques › Clinical documents
- Heading: Clinical documents
- Roles: Not allowed
- Sections: Documents this job prints
- Table columns: Number · Document · Patient · Date · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New nursing note · New care plan · New transfer note · New discharge instructions · All · Draft · Signed · Number · Document · Patient · Date · State · Open
- Status labels: Signed · Draft

### Ma journée › Documents cliniques
- Heading: Documents cliniques
- Roles: Not allowed
- Sections: Documents de ce poste
- Table columns: Numéro · Document · Patient · Date · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Nouvelle note infirmière · Nouveau plan de soins · Nouvelle note de transfert · Nouvelles consignes de sortie · Tous · Brouillon · Signé · Numéro · Document · Patient · Date · État · Ouvrir
- Status labels: Signé · Brouillon

### Tâches › Tasks
- Heading: Tasks
- Roles: Not allowed
- Tabs: Assigned to me · To verify · I assigned · Completed · Missed
- Sections: Tasks by state · Tasks by person
- Table columns: Patient · Task · From / to · Due · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New task · Report incident · Assigned to me · To verify · I assigned · Completed · Missed · All · Assigned · Accepted · Patient · Task · From / to · Due · State · Accept · Cannot do · Done · Notifications
- Status labels: Assigned · Missed · Accepted

### Rapports › Reports
- Heading: Reports
- Roles: Not allowed
- Tabs: Triage · Medicines · Ward · Orders and samples
- Sections: Arrivals by state · Priority given · Waiting time, minutes · Arrivals by hour · Documents to preview and print
- Table columns: Document · Paper · In platform · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Print shift report · Export to Excel · Triage · Medicines · Ward · Orders and samples · Document · Paper · In platform · Preview · Previous · Next
- Status labels: Template · To be built

### Aide › Rapports
- Heading: Rapports
- Roles: Not allowed
- Tabs: Trier · Médicaments · Service · Prescriptions et prélèvements
- Sections: Arrivées par état · Priorité donnée · Attente, minutes · Arrivées par heure · Documents à voir et imprimer
- Table columns: Document · Papier · Dans la plateforme · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Imprimer le rapport de poste · Exporter vers Excel · Trier · Médicaments · Service · Prescriptions et prélèvements · Document · Papier · Dans la plateforme · Aperçu · Précédent · Suivant
- Status labels: Modèle · À développer

### Tâches › Tâches
- Heading: Tâches
- Roles: Not allowed
- Tabs: Mes tâches · À vérifier · Données par moi · Terminées · Manquées
- Sections: Tâches par état · Tâches par personne
- Table columns: Patient · Tâche · De / à · À faire · État · Action
- Inline fields: Chercher un patient · Chercher dans la liste
- Buttons: Verrouiller · FR · Mon profil · Nouvelle tâche · Déclarer un incident · Mes tâches · À vérifier · Données par moi · Terminées · Manquées · Tous · Attribuée · Acceptées · Patient · Tâche · De / à · À faire · État · Accepter · Impossible · Fait
- Status labels: Attribuée · Manquées · Acceptées

## Forms

### Team & roster › Cover & swaps (1) › Ask for a swap
Opened from: Team & roster › Cover & swaps (1) › Ask for a swap. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| sd | date |  |  |
| ss | select |  | Morning 07–15; Afternoon 15–23; Night 23–07 |
| sc | select |  | Dr. Amina Bello; Dr. Eric Tanyi |

### Équipe et planning › Ask for a swap
Opened from: Équipe et planning › Ask for a swap. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| sd | date |  |  |
| ss | select |  | Morning 07–15; Afternoon 15–23; Night 23–07 |
| sc | select |  | Dr. Amina Bello; Dr. Eric Tanyi |

### Signaler un décès au médecin
Opened from: Inpatients › Report a death to the doctor. Submit button: Appeler le médecin

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient | select | yes | —; Ruth E. · MC-00131; Samuel K. · MC-00133; Grace N. · MC-00147 |
| Heure de la constatation | time | yes |  |
| Ce que vous avez observé | textarea | yes |  |
| Collègue présent | text | yes |  |

### Report a death to the doctor
Opened from: Hospitalisés › Report a death to the doctor. Submit button: Call the doctor

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient | select | yes | —; Ruth E. · MC-00131; Samuel K. · MC-00133; Grace N. · MC-00147 |
| Time found | time | yes |  |
| What you saw | textarea | yes |  |
| Colleague present | text | yes |  |

### Team & roster › Ask for a swap
Opened from: Team & roster › Ask for a swap. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| sd | date |  |  |
| ss | select |  | Morning 07–15; Afternoon 15–23; Night 23–07 |
| sc | select |  | Dr. Amina Bello; Dr. Eric Tanyi |

## Documents, previews and other dialogs

- My work › 2 (from My work › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Vital signs › 2 (from Vital signs › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Samples › 2 (from Samples › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Medication round › 2 (from Medication round › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Patients › 2 (from Patients › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Patients › More (from Patients › More): Fermer, Ouvrir le dossier, Dossier médical, Start consultation, Prescribe or order, Book appointment, Refer, Message a colleague
- Clinical documents › 2 (from Clinical documents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My workday › 2 (from My workday › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Handover › 2 (from Handover › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Incidents › 2 (from Incidents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › 2 (from Team & roster › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Reports › 2 (from Reports › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Help › 2 (from Help › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Doctor's orders › Patient › 2 (from Doctor's orders › Patient › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Team & roster › All staff (6) › 2 (from Team & roster › All staff (6) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › Cover & swaps (1) › 2 (from Team & roster › Cover & swaps (1) › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Mon travail › 2 (from Mon travail › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Signes vitaux › 2 (from Signes vitaux › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Prélèvements › 2 (from Prélèvements › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tournée des médicaments › 2 (from Tournée des médicaments › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Documents cliniques › 2 (from Documents cliniques › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Ma journée › 2 (from Ma journée › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Transmissions › 2 (from Transmissions › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Équipe et planning › 2 (from Équipe et planning › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Rapports › 2 (from Rapports › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Aide › 2 (from Aide › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Prescriptions médicales › Patient › 2 (from Prescriptions médicales › Patient › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Équipe et planning › All staff (6) › 2 (from Équipe et planning › All staff (6) › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Triage queue › 2 (from Triage queue › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Doctor's orders › 2 (from Doctor's orders › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Inpatients › 2 (from Inpatients › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Ward round › 2 (from Ward round › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- File de triage › 2 (from File de triage › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Prescriptions médicales › 2 (from Prescriptions médicales › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Hospitalisés › 2 (from Hospitalisés › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tour de salle › 2 (from Tour de salle › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › 2 (from Tasks › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Tasks › Patient › 2 (from Tasks › Patient › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Patient › Patient › 2 (from Tasks › Patient › Patient › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Tâches › 2 (from Tâches › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tâches › Patient › 2 (from Tâches › Patient › 2): Close notifications, Critical laboratory result: Grace N. Aujourd'hui 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Aujourd'hui 10:30 · Imaging · Critical, 2 urgent patients are waiting Aujourd'hui 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Aujourd'hui 10:05 · Results, Imaging report released: abdomen ultrasound Aujourd'hui 10:00 · Imaging, See all notifications
- Tâches › Patient › Patient › 2 (from Tâches › Patient › Patient › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications

## Items drawn

6 roles, 95 screens, 5 forms, 42 documents and dialogs.

## Build checklist

Tick each only after seeing it work in the new application.

### Once
- [ ] Theme copied; tokens, buttons, tables and spacing look the same side by side
- [ ] Sidebar, top bar, phone bar and search behave as drawn
- [ ] Each role sees only its own menu; the server refuses the rest
- [ ] English and French everywhere
- [ ] Phone width 375px with no sideways scroll
- [ ] Loading, offline, signed out and not allowed states
- [ ] Keyboard use, focus, contrast (WCAG 2.2 AA)
- [ ] Audit record with every change

### Screens
- [ ] My work
- [ ] Triage queue
- [ ] Vital signs
- [ ] Doctor's orders
- [ ] Samples
- [ ] Inpatients
- [ ] Medication round
- [ ] Ward round
- [ ] Patients
- [ ] Clinical documents
- [ ] My workday
- [ ] Tasks
- [ ] Handover
- [ ] Incidents
- [ ] Team & roster
- [ ] Reports
- [ ] Help
- [ ] Triage queue › Help
- [ ] Vital signs › Vital signs › EN
- [ ] Doctor's orders › Doctor's orders › FR
- [ ] Doctor's orders › Doctor's orders › Patient
- [ ] Samples › Samples › Patient
- [ ] Samples › Samples › Tube
- [ ] Medication round › Medication round › EN
- [ ] Ward round › Ward round › FR
- [ ] Patients › Patients › EN
- [ ] Clinical documents › Clinical documents › FR
- [ ] My workday › Ma journée · Friday #Dec
- [ ] Tasks › My workday · Friday #Dec
- [ ] Handover › Transmissions
- [ ] Incidents › Incidents
- [ ] Team & roster › Équipe et planning
- [ ] Team & roster › Équipe et planning (2)
- [ ] Team & roster › Team & roster
- [ ] Reports › Team & roster
- [ ] Help › Aide
- [ ] Mon travail
- [ ] File de triage
- [ ] Signes vitaux
- [ ] Prescriptions médicales
- [ ] Prélèvements
- [ ] Hospitalisés
- [ ] Tournée des médicaments
- [ ] Tour de salle
- [ ] Documents cliniques
- [ ] Ma journée
- [ ] Tâches
- [ ] Transmissions
- [ ] Équipe et planning
- [ ] Rapports
- [ ] Aide
- [ ] File de triage › Aide
- [ ] Signes vitaux › Signes vitaux › FR
- [ ] Prescriptions médicales › Prescriptions médicales › EN
- [ ] Prescriptions médicales › Prescriptions médicales › Patient
- [ ] Prélèvements › Prélèvements › Patient
- [ ] Prélèvements › Prélèvements › Tube
- [ ] Tournée des médicaments › Tournée des médicaments › FR
- [ ] Tour de salle › Tour de salle › EN
- [ ] Patients › Patients › FR
- [ ] Documents cliniques › Documents cliniques › EN
- [ ] Ma journée › My workday · Friday #Dec
- [ ] Tâches › Ma journée · Friday #Dec
- [ ] Transmissions › Handover
- [ ] Incidents › Incidents (2)
- [ ] Équipe et planning › Team & roster
- [ ] Équipe et planning › Team & roster (2)
- [ ] Équipe et planning › Équipe et planning
- [ ] Aide › Help
- [ ] Vital signs › Incidents
- [ ] Doctor's orders › Doctor's orders › EN
- [ ] Samples › Samples › FR
- [ ] Inpatients › Inpatients › EN
- [ ] Inpatients › Inpatients › Admission
- [ ] Medication round › Medication round › FR
- [ ] Ward round › Ward round › EN
- [ ] Signes vitaux › Incidents
- [ ] Prescriptions médicales › Prescriptions médicales › FR
- [ ] Prélèvements › Prélèvements › EN
- [ ] Hospitalisés › Hospitalisés › FR
- [ ] Hospitalisés › Hospitalisés › Admission
- [ ] Tournée des médicaments › Tournée des médicaments › EN
- [ ] Tour de salle › Tour de salle › FR
- [ ] Clinical documents › Documents cliniques
- [ ] My workday › Clinical documents
- [ ] Tasks › Tâches
- [ ] Reports › Rapports
- [ ] Help › Reports
- [ ] Tasks › Tasks
- [ ] Documents cliniques › Clinical documents
- [ ] Ma journée › Documents cliniques
- [ ] Tâches › Tasks
- [ ] Rapports › Reports
- [ ] Aide › Rapports
- [ ] Tâches › Tâches

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Team & roster › Cover & swaps (1) › Ask for a swap
- [ ] Équipe et planning › Ask for a swap
- [ ] Signaler un décès au médecin
- [ ] Report a death to the doctor
- [ ] Team & roster › Ask for a swap

### Documents and dialogs
- [ ] My work › 2
- [ ] Vital signs › 2
- [ ] Samples › 2
- [ ] Medication round › 2
- [ ] Patients › 2
- [ ] Patients › More
- [ ] Clinical documents › 2
- [ ] My workday › 2
- [ ] Handover › 2
- [ ] Incidents › 2
- [ ] Team & roster › 2
- [ ] Reports › 2
- [ ] Help › 2
- [ ] Doctor's orders › Patient › 2
- [ ] Team & roster › All staff (6) › 2
- [ ] Team & roster › Cover & swaps (1) › 2
- [ ] Mon travail › 2
- [ ] Signes vitaux › 2
- [ ] Prélèvements › 2
- [ ] Tournée des médicaments › 2
- [ ] Documents cliniques › 2
- [ ] Ma journée › 2
- [ ] Transmissions › 2
- [ ] Équipe et planning › 2
- [ ] Rapports › 2
- [ ] Aide › 2
- [ ] Prescriptions médicales › Patient › 2
- [ ] Équipe et planning › All staff (6) › 2
- [ ] Triage queue › 2
- [ ] Doctor's orders › 2
- [ ] Inpatients › 2
- [ ] Ward round › 2
- [ ] File de triage › 2
- [ ] Prescriptions médicales › 2
- [ ] Hospitalisés › 2
- [ ] Tour de salle › 2
- [ ] Tasks › 2
- [ ] Tasks › Patient › 2
- [ ] Tasks › Patient › Patient › 2
- [ ] Tâches › 2
- [ ] Tâches › Patient › 2
- [ ] Tâches › Patient › Patient › 2

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
