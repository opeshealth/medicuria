// EN/FR text of the hospital areas screens. No specification code is shown to staff.
import {Baby,BedDouble,BriefcaseMedical,FlaskConical,HeartPulse,MapPin,Pill,Scan,Scissors,Siren,Stethoscope,Users,type LucideIcon} from "lucide-react";
import type {AreaKind} from "../../lib/hospital-areas/areas.mjs";

export type Lang="en"|"fr";
export const KIND_ICONS:Record<AreaKind,LucideIcon>={DUTY_ROOM:BriefcaseMedical,OPD:Stethoscope,IPD:BedDouble,EMERGENCY:Siren,THEATRE:Scissors,MATERNITY:Baby,
 PAEDIATRICS:Users,INTENSIVE_CARE:HeartPulse,LABORATORY:FlaskConical,IMAGING:Scan,PHARMACY:Pill,OTHER:MapPin};

export const TEXT={
 en:{
  title:"Hospital areas",lead:"The areas of this hospital, as the administrator set them up. Open an area to see its patients and staff.",
  loading:"Loading the hospital areas…",failed:"The hospital areas could not be loaded.",retry:"Retry",
  notConfigured:"No hospital areas have been set up yet. An administrator adds them in Hospital settings, under Departments, wards and consultation points.",
  mine:"Your areas",all:"All areas",mineHint:"Your area",openArea:"Open",
  notFound:"This area does not exist or is no longer in use.",back:"All hospital areas",
  queue:"Outpatient queue now",queueNone:"No patient is waiting at this area's consultation points.",
  waiting:"Waiting",called:"Called",inConsultation:"In consultation",emergency:"Emergency",
  queueDenied:"You do not have access to the consultation queue of this area.",queueFailed:"The consultation queue could not be loaded.",
  point:"Consultation point",patient:"Patient",status:"Status",open:"Open",openQueue:"Open the triage queue",
  inpatients:"Admitted patients",inpatientsNone:"No patient is in a bed in this area's wards.",bed:"Bed",ward:"Ward",free:"free",occupied:"occupied",
  bedsDenied:"You do not have access to the beds of this area.",bedsFailed:"The beds of this area could not be loaded.",openBoard:"Open the bed board",
  wardUnknown:"Ward no longer found",
  duty:"Staff on duty now",dutyNone:"No one is rostered on duty now in this area's departments.",dutyDenied:"You do not have access to the duty roster.",
  dutyFailed:"The duty roster could not be loaded.",until:"until",openRoster:"Open the staff roster",
  nothingLinked:"No ward, consultation point or department is linked to this area yet, so there is nothing to show. An administrator links them in Hospital settings.",
  theatre:"Open the theatre schedule",
  // editor
  editorTitle:"Hospital areas",editorNote:"Name the areas of the hospital and link each one to its wards, consultation points and departments. Staff see the areas in Hospital areas; each area page shows only what the linked services allow the person to see.",
  add:"Add area",remove:"Remove",save:"Save areas",saving:"Saving…",saved:"The hospital areas are saved.",reason:"Reason for this change",
  reasonHint:"5 to 300 characters, kept in the change history.",code:"Short code",codeHint:"Capital letters, digits and _; used in the address. Cannot be changed after saving.",
  kind:"Kind of area",nameEn:"Name in English",nameFr:"Name in French",active:"In use",wards:"Wards",points:"Consultation points",departments:"Departments (duty roster)",
  linksHint:"Up to 8 of each.",listFailed:"This list could not be loaded.",noneToLink:"None set up yet.",
  cannotEdit:"You can see the areas but not change them.",stale:"Someone else changed the areas. Reload them, then make your change again.",
  refused:"The areas were not saved. Check the highlighted field.",unsaved:"Unsaved changes",reload:"Reload",
  problem_code:"Give a unique short code: a capital letter, then capital letters, digits or _ (2 to 32).",problem_kind:"Choose the kind of area.",
  problem_nameEn:"Give the English name (1 to 80 characters).",problem_nameFr:"Give the French name (1 to 80 characters).",
  problem_links:"Link at most 8 of each, 160 in all.",problem_count:"At most 30 areas.",problem_reason:"Give a reason of 5 to 300 characters.",
  areaN:"Area",empty:"No area yet. Add the first one.",edit:"Edit",view:"View",close:"Close",unnamed:"New area",inactive:"Not in use"
 },
 fr:{
  title:"Services de l'hôpital",lead:"Les services de cet hôpital, tels que l'administrateur les a définis. Ouvrez un service pour voir ses patients et son personnel.",
  loading:"Chargement des services de l'hôpital…",failed:"Les services de l'hôpital n'ont pas pu être chargés.",retry:"Réessayer",
  notConfigured:"Aucun service de l'hôpital n'a encore été défini. Un administrateur les ajoute dans Paramètres de l'hôpital, rubrique Services, unités et points de consultation.",
  mine:"Vos services",all:"Tous les services",mineHint:"Votre service",openArea:"Ouvrir",
  notFound:"Ce service n'existe pas ou n'est plus utilisé.",back:"Tous les services de l'hôpital",
  queue:"File de consultation en ce moment",queueNone:"Aucun patient n'attend aux points de consultation de ce service.",
  waiting:"En attente",called:"Appelé",inConsultation:"En consultation",emergency:"Urgence",
  queueDenied:"Vous n'avez pas accès à la file de consultation de ce service.",queueFailed:"La file de consultation n'a pas pu être chargée.",
  point:"Point de consultation",patient:"Patient",status:"Statut",open:"Ouvrir",openQueue:"Ouvrir la file de triage",
  inpatients:"Patients hospitalisés",inpatientsNone:"Aucun patient n'occupe un lit dans les unités de ce service.",bed:"Lit",ward:"Unité",free:"libres",occupied:"occupés",
  bedsDenied:"Vous n'avez pas accès aux lits de ce service.",bedsFailed:"Les lits de ce service n'ont pas pu être chargés.",openBoard:"Ouvrir le tableau des lits",
  wardUnknown:"Unité introuvable",
  duty:"Personnel de garde en ce moment",dutyNone:"Personne n'est de garde en ce moment dans les départements de ce service.",dutyDenied:"Vous n'avez pas accès au planning de garde.",
  dutyFailed:"Le planning de garde n'a pas pu être chargé.",until:"jusqu'à",openRoster:"Ouvrir le planning du personnel",
  nothingLinked:"Aucune unité, aucun point de consultation ni département n'est encore lié à ce service : il n'y a rien à afficher. Un administrateur les lie dans Paramètres de l'hôpital.",
  theatre:"Ouvrir le programme opératoire",
  editorTitle:"Services de l'hôpital",editorNote:"Nommez les services de l'hôpital et liez chacun à ses unités, points de consultation et départements. Le personnel voit les services dans Services de l'hôpital ; chaque page de service n'affiche que ce que les services liés autorisent la personne à voir.",
  add:"Ajouter un service",remove:"Retirer",save:"Enregistrer les services",saving:"Enregistrement…",saved:"Les services de l'hôpital sont enregistrés.",reason:"Motif de la modification",
  reasonHint:"5 à 300 caractères, conservés dans l'historique.",code:"Code court",codeHint:"Majuscules, chiffres et _ ; utilisé dans l'adresse. Ne peut plus être modifié après l'enregistrement.",
  kind:"Type de service",nameEn:"Nom en anglais",nameFr:"Nom en français",active:"En service",wards:"Unités",points:"Points de consultation",departments:"Départements (planning de garde)",
  linksHint:"8 au plus de chaque.",listFailed:"Cette liste n'a pas pu être chargée.",noneToLink:"Aucun n'est encore défini.",
  cannotEdit:"Vous pouvez voir les services mais pas les modifier.",stale:"Quelqu'un d'autre a modifié les services. Rechargez-les, puis refaites votre modification.",
  refused:"Les services n'ont pas été enregistrés. Vérifiez le champ signalé.",unsaved:"Modifications non enregistrées",reload:"Recharger",
  problem_code:"Donnez un code court unique : une majuscule, puis des majuscules, chiffres ou _ (2 à 32).",problem_kind:"Choisissez le type de service.",
  problem_nameEn:"Donnez le nom en anglais (1 à 80 caractères).",problem_nameFr:"Donnez le nom en français (1 à 80 caractères).",
  problem_links:"Liez 8 éléments au plus de chaque, 160 au total.",problem_count:"30 services au plus.",problem_reason:"Donnez un motif de 5 à 300 caractères.",
  areaN:"Service",empty:"Aucun service pour l'instant. Ajoutez le premier.",edit:"Modifier",view:"Voir",close:"Fermer",unnamed:"Nouveau service",inactive:"Hors service"
 }
} satisfies Record<Lang,Record<string,string>>;
export type Text=Record<keyof typeof TEXT.en,string>;
