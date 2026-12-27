/**
 * The privacy notice shown before and after sign-in. The standard text says in plain words what the system does with information; it claims no legal
 * basis and names no authority. A hospital replaces it with its own approved wording on the settings page, or at installation (registers/facility-settings.d/privacy-notice.json):
 * MEDICURIA_PRIVACY_NOTICE_EN, MEDICURIA_PRIVACY_NOTICE_FR and MEDICURIA_PRIVACY_NOTICE_VERSION. A blank line, or " || ", starts a new paragraph.
 */
export const STANDARD_VERSION="standard-1";
const STANDARD={
 en:[
  ["Who this is for","Patients, the people who care for them, and staff of {hospital}."],
  ["What we keep","For patients: identity and contact details, visits, examinations, results, treatment, bills and insurance. For staff: identity and contact details, employment, working time, pay and professional documents."],
  ["Why we keep it","To care for patients safely, to run the hospital, to bill and pay correctly, and to meet the hospital’s obligations."],
  ["Who can see it","Only staff whose work needs it. Openings and changes are recorded with the name of the person and the time."],
  ["Who else may receive it","Another health facility a patient is referred to, an insurer that pays for the care, or an authority entitled to ask. The phone apps use outside services for updates and notifications; these receive a code for the phone, not the medical record."],
  ["How long we keep it","For the period set by the hospital. Ask the hospital for the period that applies to your record."],
  ["What you can ask","You can ask to see your information, to have a mistake corrected, to receive a copy, to object to a use or to limit it, or to make a complaint. Ask at reception, or contact the hospital: {contact}"]
 ],
 fr:[
  ["À qui s’adresse cette page","Aux patients, à leurs accompagnants et au personnel de {hospital}."],
  ["Ce que nous conservons","Pour les patients : identité et coordonnées, visites, examens, résultats, traitements, factures et assurance. Pour le personnel : identité et coordonnées, emploi, temps de travail, paie et documents professionnels."],
  ["Pourquoi nous le conservons","Pour soigner les patients en sécurité, faire fonctionner l’hôpital, facturer et payer correctement, et respecter les obligations de l’hôpital."],
  ["Qui peut le voir","Seulement le personnel dont le travail l’exige. Les consultations et les modifications sont enregistrées avec le nom de la personne et l’heure."],
  ["Qui d’autre peut le recevoir","Un autre établissement de santé vers lequel un patient est adressé, un assureur qui prend en charge les soins, ou une autorité en droit de le demander. Les applications mobiles utilisent des services extérieurs pour les mises à jour et les notifications ; ceux-ci reçoivent un code du téléphone, pas le dossier médical."],
  ["Combien de temps nous le conservons","Pendant la durée fixée par l’hôpital. Demandez à l’hôpital la durée qui s’applique à votre dossier."],
  ["Ce que vous pouvez demander","Vous pouvez demander à voir vos informations, à faire corriger une erreur, à recevoir une copie, à vous opposer à un usage ou à le limiter, ou déposer une réclamation. Adressez-vous à la réception, ou contactez l’hôpital : {contact}"]
 ]
};
const MAX=12000;
/** {version, own, sections:[heading or null, text][]}. The hospital's own text is used for a language only when it wrote one for that language. */
export function privacyNotice(lang,hospital,env={}){
 const fr=lang==="fr",raw=env[fr?"MEDICURIA_PRIVACY_NOTICE_FR":"MEDICURIA_PRIVACY_NOTICE_EN"];
 const own=typeof raw==="string"&&raw.trim()&&raw.length<=MAX;
 if(own)return {version:(env.MEDICURIA_PRIVACY_NOTICE_VERSION??"").trim().slice(0,40)||"hospital",own:true,
  sections:raw.split(/\r?\n\s*\r?\n|\s\|\|\s/).map(p=>p.trim()).filter(Boolean).map(p=>[null,p])};
 const name=hospital?.hospitalName||(fr?"cet hôpital":"this hospital");
 const contact=[hospital?.address,hospital?.phone,hospital?.email].filter(Boolean).join(" · ")||(fr?"à l’accueil.":"at the front desk.");
 return {version:STANDARD_VERSION,own:false,sections:STANDARD[fr?"fr":"en"].map(([h,p])=>[h,p.replace("{hospital}",name).replace("{contact}",contact)])};
}
