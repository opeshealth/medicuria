/** Plain words for the refusal codes of registration, arrivals and booking: [English, French]. Plain TypeScript, tested in node. */
export const CODES: Record<string, [string, string]> = {
  patient_deceased: ['This record says the patient has died, so nothing new can be added. Check the patient number; if the record is wrong, tell the records office.', 'Ce dossier indique que le patient est décédé : rien de nouveau ne peut être ajouté. Vérifiez le numéro du patient ; si le dossier est faux, prévenez les archives.'],
  patient_mismatch: ['The proof is for another record. Search for the patient again.', 'La preuve concerne un autre dossier. Recherchez de nouveau le patient.'],
  evidence_mismatch: ['The name or date of birth does not match the record. Check them again.', 'Le nom ou la date de naissance ne correspond pas au dossier. Vérifiez-les.'],
  evidence_kind_not_accepted: ['This hospital does not accept a name and date of birth check. Use the desk computer.', 'Cet hôpital n’accepte pas le contrôle nom et date de naissance. Utilisez le poste du bureau.'],
  verified_identity_required: ['Booking needs a verified identity. Ask a colleague to verify it first.', 'La réservation exige une identité vérifiée. Demandez d’abord à un collègue de la vérifier.'],
  second_person_required: ['You registered this patient and the identity is not yet verified. A colleague must book.', 'Vous avez enregistré ce patient et l’identité n’est pas encore vérifiée. Un collègue doit réserver.'],
  patient_merged: ['This record was merged. Search again.', 'Ce dossier a été fusionné. Recherchez de nouveau.'],
  proof_issuer_not_configured: ['This hospital has not set up identity proofs.', 'Cet hôpital n’a pas configuré les preuves d’identité.'],
  identity_proof_not_configured: ['Scheduling cannot check identity proofs here.', 'La planification ne peut pas contrôler les preuves ici.'],
  identity_proof_replayed: ['This proof was already used. Confirm the identity again.', 'Cette preuve a déjà été utilisée. Confirmez de nouveau l’identité.'],
  identity_proof_expired: ['The proof is out of date. Confirm the identity again.', 'La preuve n’est plus valable. Confirmez de nouveau l’identité.'],
  identifier_in_use: ['This document number is already on another record. Look for that record first.', 'Ce numéro de pièce est déjà dans un autre dossier. Cherchez d’abord ce dossier.'],
  maker_checker_same_person: ['You asked for this or prepared it, so another person must decide it.', 'Vous l’avez demandé ou préparé : une autre personne doit décider.'],
  open_work: ['Work is still open on the record to close. Open the list again, look at it, then tick the box.', 'Du travail est encore ouvert sur le dossier à fermer. Rouvrez la liste, regardez-le, puis cochez la case.'],
  stale_merge_basis: ['One of the two records changed since the request. Refuse this merge and ask for a new one.', 'L’un des deux dossiers a changé depuis la demande. Refusez cette fusion et demandez-en une nouvelle.'],
};
