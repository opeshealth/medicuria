/**
 * The rights behind the forms of the hospital settings page: the service that checks each one, and the jobs that hold it in the standard set-up
 * (deploy/synthetic/init/job-accounts.catalog). The page uses them to say who changes a value instead of showing a form that ends in a refusal.
 * A hint only: it grants nothing, the services decide.
 */
export const SETTING_RIGHTS=Object.freeze({
 "clinical:workflow_rules":["clinical","the hospital director","la direction de l’hôpital"],
 "clinical:record_access_rule":["clinical","the IT administrator","l’administrateur informatique"],
 "clinical:order_flow_settings":["clinical","the hospital director","la direction de l’hôpital"],
 "consultation:manage":["clinical","the reception staff","le personnel de l’accueil"],
 "nursing_policy:propose":["clinical","the nursing staff","le personnel infirmier"],
 "lab:config_propose":["clinical","the laboratory staff","le personnel du laboratoire"],
 "imaging:config-draft":["clinical","the radiologist","le radiologue"],
 "m02:facility_settings":["scheduling","the reception staff","le personnel de l’accueil"],
 "m14:configure":["operations","the theatre nurse","l’infirmier du bloc opératoire"],
 "m19:config":["operations","the billing officer, the finance manager, the cashier or the IT administrator","l’agent de facturation, le responsable financier, le caissier ou l’administrateur informatique"],
 "m22:configure":["operations","the head storekeeper","le responsable du magasin"],
 "m18:config_manage":["portal","the head of medical records","le responsable des dossiers médicaux"],
 "observation:settings_manage":["clinical","the IT administrator","l’administrateur informatique"],
 "imaging:config-approve":["clinical","the head of radiology","le responsable de l’imagerie"],
 "m18:portal_settings":["portal","the head of medical records","le responsable des dossiers médicaux"],
 "m26:settings_manage":["nutrition","the head of dietetics","le responsable de la diététique"],
 "m28:source_manage":["analytics","the statistician","le statisticien"],
 "m33:read":["operations","the IT administrator","l’administrateur informatique"],
 "m37:approve":["operations","the hospital director","la direction de l’hôpital"],
 "m30:governance_settings":["content","the hospital director, the facility administrator or the IT administrator","la direction de l’hôpital, l’administrateur de l’établissement ou l’administrateur informatique"],
 "m24:rules_manage":["hr","human resources or the hospital director","les ressources humaines ou la direction de l’hôpital"],
 "m32:case_review":["privacy","the privacy and audit officer","l’agent de confidentialité et d’audit"],
});
/** The right itself when it is one of those above; null when the register's words are not a single known right. */
export const settingRight=permission=>Object.hasOwn(SETTING_RIGHTS,permission)?permission:null;
export function whoChanges(permission,lang){
 const right=settingRight(permission);
 if(!right)return null;
 return lang==="fr"?"Dans la configuration standard, cette valeur est modifiée par "+SETTING_RIGHTS[right][2]+". Votre poste peut la voir, pas la modifier."
  :"In the standard set-up this value is changed by "+SETTING_RIGHTS[right][1]+". Your job can see it, not change it.";
}
