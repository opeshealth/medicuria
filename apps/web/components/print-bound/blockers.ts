/** Words for the issuance gate keys, so staff never read a code. French is a draft that needs native-speaker review. */
const LABELS:Record<string,readonly [string,string]>={
 authenticated:["Verified sign-in","Connexion vérifiée"],
 tenantVerified:["Verified organisation","Organisation vérifiée"],
 facilityVerified:["Verified facility","Établissement vérifié"],
 resourceAuthorized:["Permission for this record","Autorisation sur ce dossier"],
 permittedDisclosure:["Permitted disclosure","Divulgation autorisée"],
 currentServerVersion:["Current version of the record","Version actuelle du dossier"],
 sourceImmutable:["Locked source record","Dossier source verrouillé"],
 templateVersionApproved:["Approved template version","Version du modèle approuvée"],
 authorVerified:["Verified author","Auteur vérifié"],
 signerVerified:["Verified signer","Signataire vérifié"],
 retentionPolicyResolved:["Retention rule decided","Règle de conservation fixée"],
 auditOutboxCommitted:["Recorded audit entry","Trace d'audit enregistrée"],
 serverIssueReceiptVerified:["Issue receipt from the server","Accusé de délivrance du serveur"],
 nonceReplayProtected:["Protection against duplicate issue","Protection contre une double délivrance"],
 clinicalApproval:["Clinical approval","Approbation clinique"],
 independentReviewCompleted:["Independent review","Relecture indépendante"],
 qualityControlVerified:["Quality control","Contrôle qualité"],
 patientContextVerified:["Verified patient context","Contexte patient vérifié"],
 secondIdentifierChecked:["Second patient identifier checked","Second identifiant du patient contrôlé"],
 paymentLedgerReconciled:["Reconciled payment ledger","Grand livre des paiements rapproché"],
 jurisdictionVerified:["Verified legal and tax rules","Règles légales et fiscales vérifiées"],
 prescriptionSafetyVerified:["Prescription safety check","Contrôle de sécurité de la prescription"],
 resultValidationCompleted:["Validated results","Résultats validés"],
 barcodePrinterValidated:["Validated barcode printer","Imprimante à codes-barres validée"],
 templateApprovalNotRecorded:["Template approval is not recorded","L'approbation du modèle n'est pas enregistrée"],
 productionIssuanceServiceNotImplemented:["The document issuing service is not available","Le service de délivrance des documents n'est pas disponible"]
};
export function blockerText(key:string,lang:"en"|"fr"):string{
 return LABELS[key]?.[lang==="fr"?1:0]??(lang==="fr"?"Autre condition de délivrance":"Other release requirement");
}
