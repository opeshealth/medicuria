/** The specialty clinics, their three stages and the groups of fields of each. */
export type Locale = "en" | "fr";
export type Stage = "ASSESSMENT" | "TREATMENT" | "FOLLOWUP";
export type GroupLabel = { en: string; fr: string };

export type PackageScreen = {
  id: string;
  packageCode: string;
  pkg: string;
  stage: Stage;
  kind: string;
  en: string;
  fr: string;
  groups: GroupLabel[];
};

export const KIND: Record<Stage, string> = {
  ASSESSMENT: "SPECIALTY_ASSESSMENT",
  TREATMENT: "SPECIALTY_TREATMENT",
  FOLLOWUP: "SPECIALTY_FOLLOWUP",
};

type PackageDef = {
  prefix: string;
  code: string;
  en: string;
  fr: string;
  assessmentGroups: GroupLabel[];
  treatmentGroups: GroupLabel[];
  followupGroups: GroupLabel[];
};

export const SPECIALTY_PACKAGES: PackageDef[] = [
  {
    prefix: "M17-P01",
    code: "OBGYN",
    en: "Obstetrics and gynecology",
    fr: "Obstétrique et gynécologie",
    assessmentGroups: [
      { en: "Obstetric history, GPAL & gestational age", fr: "Antécédents obstétricaux, GPAL et âge gestationnel" },
      { en: "Antenatal / labour examination & fetal status", fr: "Examen prénatal / du travail et état fœtal" },
      { en: "Risk factors & maternal screening", fr: "Facteurs de risque et dépistage maternel" },
      { en: "Clinical impression & birth plan", fr: "Impression clinique et projet de naissance" },
    ],
    treatmentGroups: [
      { en: "Antenatal / intrapartum intervention & uterotonics", fr: "Intervention prénatale / intrapartum et utérotoniques" },
      { en: "Delivery / procedure summary & blood loss", fr: "Résumé de l'accouchement / acte et pertes sanguines" },
      { en: "Neonatal APGAR & immediate newborn care", fr: "APGAR néonatal et soins immédiats au nouveau-né" },
      { en: "Postpartum safety checks & discharge instructions", fr: "Contrôles post-partum et consignes de sortie" },
    ],
    followupGroups: [
      { en: "Postnatal maternal recovery & blood pressure", fr: "Récupération maternelle post-natale et tension artérielle" },
      { en: "Breastfeeding, contraception & newborn progress", fr: "Allaitement, contraception et évolution du nouveau-né" },
    ],
  },
  {
    prefix: "M17-P02",
    code: "PEDIATRICS_NEONATOLOGY",
    en: "Pediatrics and neonatology",
    fr: "Pédiatrie et néonatologie",
    assessmentGroups: [
      { en: "Presenting symptoms, feeding & caregiver history", fr: "Symptômes, alimentation et récit de l'accompagnant" },
      { en: "Growth anthropometry & PEWS vital signs", fr: "Anthropométrie de croissance et constantes PEWS" },
      { en: "Developmental milestones & immunization status", fr: "Étapes du développement et statut vaccinal" },
      { en: "Paediatric clinical impression & hydration status", fr: "Impression clinique pédiatrique et hydratation" },
    ],
    treatmentGroups: [
      { en: "Weight-based therapy & maintenance fluid plan", fr: "Traitement pondéral et plan de réhydratation" },
      { en: "Respiratory / phototherapy / nutritional support", fr: "Support respiratoire / photothérapie / nutritionnel" },
      { en: "Caregiver counselling & red-flag education", fr: "Conseils aux parents et signes d'alerte" },
    ],
    followupGroups: [
      { en: "Weight gain, catch-up growth & feeding tolerance", fr: "Prise de poids, croissance et tolérance alimentaire" },
      { en: "Immunization schedule & next review plan", fr: "Calendrier vaccinal et prochain contrôle" },
    ],
  },
  {
    prefix: "M17-P03",
    code: "CARDIOLOGY",
    en: "Cardiology",
    fr: "Cardiologie",
    assessmentGroups: [
      { en: "Cardiovascular symptoms, chest pain & NYHA class", fr: "Symptômes cardiovasculaires, douleur thoracique et classe NYHA" },
      { en: "Haemodynamics, NEWS2 & cardiopulmonary exam", fr: "Hémodynamique, NEWS2 et examen cardio-pulmonaire" },
      { en: "12-lead ECG, biomarkers & echocardiography", fr: "ECG 12 dérivations, biomarqueurs et échocardiographie" },
      { en: "Cardiovascular risk stratification & plan", fr: "Stratification du risque cardiovasculaire et plan" },
    ],
    treatmentGroups: [
      { en: "Guideline-directed medical therapy & anticoagulation", fr: "Traitement médical optimal et anticoagulation" },
      { en: "Interventional / rhythm / device management", fr: "Prise en charge interventionnelle / rythmologie / dispositif" },
      { en: "Fluid balance, telemetry & safety monitoring", fr: "Bilan hydrique, télémétrie et surveillance de sécurité" },
    ],
    followupGroups: [
      { en: "Symptom tolerance, BP/HR control & medication adherence", fr: "Tolérance des symptômes, contrôle TA/FC et observance" },
      { en: "Repeat ECG / Echo / lipid & renal surveillance", fr: "Suivi ECG / Écho / bilan lipidique et rénal" },
    ],
  },
  {
    prefix: "M17-P04",
    code: "DENTISTRY",
    en: "Dentistry",
    fr: "Dentisterie",
    assessmentGroups: [
      { en: "Chief dental complaint & pain history", fr: "Motif dentaire principal et antécédents douloureux" },
      { en: "Odontogram, periodontal & oral mucosa findings", fr: "Odontogramme, parodonte et examen de la muqueuse buccale" },
      { en: "Dental radiographs & diagnostic impression", fr: "Radiographies dentaires et diagnostic" },
    ],
    treatmentGroups: [
      { en: "Dental procedure, tooth FDI numbers & anaesthesia", fr: "Acte dentaire, dents FDI et anesthésie" },
      { en: "Restorative / surgical materials & haemostasis", fr: "Matériaux restaurateurs / chirurgie et hémostase" },
      { en: "Post-procedure analgesia & oral hygiene instructions", fr: "Analgésie post-acte et consignes d'hygiène bucco-dentaire" },
    ],
    followupGroups: [
      { en: "Wound healing, occlusion & suture / prosthesis check", fr: "Cicatrisation, occlusion et contrôle sutures / prothèse" },
      { en: "Preventive recall & periodontal maintenance", fr: "Suivi préventif et maintenance parodontale" },
    ],
  },
  {
    prefix: "M17-P05",
    code: "DERMATOLOGY",
    en: "Dermatology",
    fr: "Dermatologie",
    assessmentGroups: [
      { en: "Lesion onset, evolution, pruritus & exposure history", fr: "Début des lésions, évolution, prurit et expositions" },
      { en: "Morphology, anatomic distribution & BSA affected", fr: "Morphologie, topographie et surface corporelle atteinte" },
      { en: "Dermoscopy / biopsy plan & differential diagnosis", fr: "Dermoscopie / biopsie et diagnostic différentiel" },
    ],
    treatmentGroups: [
      { en: "Topical / systemic regimen & phototherapy plan", fr: "Traitement topique / systémique et photothérapie" },
      { en: "Procedural / wound care & biopsy site instructions", fr: "Acte / pansements et soins du site de biopsie" },
    ],
    followupGroups: [
      { en: "Lesion clearance, adverse effects & lab monitoring", fr: "Régression des lésions, effets indésirables et biologie" },
      { en: "Long-term flare prevention & skin protection", fr: "Prévention des poussées et protection cutanée" },
    ],
  },
  {
    prefix: "M17-P06",
    code: "ENDOCRINOLOGY_CHRONIC",
    en: "Endocrinology and chronic disease",
    fr: "Endocrinologie et maladies chroniques",
    assessmentGroups: [
      { en: "Metabolic / chronic cohort history & adherence", fr: "Historique métabolique / cohorte chronique et observance" },
      { en: "Anthropometry, BMI, blood pressure & foot/eye screen", fr: "Anthropométrie, IMC, TA et dépistage pied/œil" },
      { en: "Glycaemic, endocrine, renal & viral/cohort biomarkers", fr: "Biomarqueurs glycémiques, endocriniens, rénaux et cohorte" },
      { en: "Disease staging & complication risk assessment", fr: "Stade de la maladie et évaluation des complications" },
    ],
    treatmentGroups: [
      { en: "Medication titration, insulin / cohort regimen", fr: "Titration thérapeutique, insuline / schéma de cohorte" },
      { en: "Nutritional, lifestyle & self-monitoring plan", fr: "Plan nutritionnel, mode de vie et autosurveillance" },
    ],
    followupGroups: [
      { en: "HbA1c / viral load / target achievement & adherence", fr: "HbA1c / charge virale / cibles atteintes et observance" },
      { en: "Screening recall & refill / cohort retention plan", fr: "Rappel de dépistage et plan de rétention en cohorte" },
    ],
  },
  {
    prefix: "M17-P07",
    code: "ONCOLOGY",
    en: "Oncology",
    fr: "Oncologie",
    assessmentGroups: [
      { en: "Primary tumour site, histology & TNM staging", fr: "Site tumoral primitif, histologie et stadification TNM" },
      { en: "ECOG performance status, BSA & organ function", fr: "Statut ECOG, surface corporelle et fonction d'organe" },
      { en: "Multidisciplinary tumour board & treatment intent", fr: "Réunion de concertation pluridisciplinaire et intention thérapeutique" },
    ],
    treatmentGroups: [
      { en: "Systemic regimen, cycle number & BSA-adjusted doses", fr: "Protocole systémique, cycle et doses ajustées à la SC" },
      { en: "Pre-medications, antiemetics & infusion tolerance", fr: "Prémédications, antiémétiques et tolérance de perfusion" },
      { en: "CTCAE toxicity review & supportive care", fr: "Revue de toxicité CTCAE et soins de support" },
    ],
    followupGroups: [
      { en: "Interval toxicity, CBC/biochemistry & symptom control", fr: "Toxicité d'intervalle, NFS/biochimie et contrôle des symptômes" },
      { en: "Response imaging & next cycle clearance", fr: "Imagerie de réponse et autorisation du cycle suivant" },
    ],
  },
  {
    prefix: "M17-P08",
    code: "REHABILITATION",
    en: "Rehabilitation",
    fr: "Réadaptation",
    assessmentGroups: [
      { en: "Functional baseline, mobility & Barthel / ADL status", fr: "Niveau fonctionnel, mobilité et autonomie (Barthel)" },
      { en: "Musculoskeletal, neurological & pain assessment", fr: "Examen musculo-squelettique, neurologique et douleur" },
      { en: "Rehabilitation goals & assistive device needs", fr: "Objectifs de réadaptation et besoins en aides techniques" },
    ],
    treatmentGroups: [
      { en: "Physiotherapy / occupational / speech session summary", fr: "Résumé des séances de kinésithérapie / ergothérapie / orthophonie" },
      { en: "Tolerance, vitals response & adaptive equipment", fr: "Tolérance, réponse hémodynamique et appareillage" },
    ],
    followupGroups: [
      { en: "Functional gains, discharge readiness & home programme", fr: "Progrès fonctionnels, préparation à la sortie et programme à domicile" },
      { en: "Caregiver training & community reintegration", fr: "Formation des aidants et réinsertion communautaire" },
    ],
  },
];

/** Names of every code the specialty service knows (registers/m17-specialty-registry-v1.json), plus older
 * spellings, so staff never see a raw service code such as "OBGYN" or "ENT_AUDIOLOGY". */
const EXTRA_PACKAGE_LABELS: Record<string, GroupLabel> = {
  obgyn: { en: "Obstetrics and gynecology", fr: "Obstétrique et gynécologie" },
  pediatrics_neonatology: { en: "Pediatrics and neonatology", fr: "Pédiatrie et néonatologie" },
  endocrinology_chronic: { en: "Endocrinology and chronic disease", fr: "Endocrinologie et maladies chroniques" },
  ent_audiology: { en: "ENT and audiology", fr: "ORL et audiologie" },
  nephrology_dialysis: { en: "Nephrology and dialysis", fr: "Néphrologie et dialyse" },
  psychiatry: { en: "Psychiatry", fr: "Psychiatrie" },
  rheumatology: { en: "Rheumatology", fr: "Rhumatologie" },
  hematology: { en: "Hematology", fr: "Hématologie" },
  infectious_disease: { en: "Infectious disease medicine", fr: "Maladies infectieuses" },
  palliative_medicine: { en: "Palliative medicine", fr: "Médecine palliative" },
  obstetrics:{ en: "Obstetrics and gynecology", fr: "Obstétrique et gynécologie" },
  pediatrics: { en: "Pediatrics and neonatology", fr: "Pédiatrie et néonatologie" },
  cardiology: { en: "Cardiology", fr: "Cardiologie" },
  dentistry: { en: "Dentistry", fr: "Dentisterie" },
  dental: { en: "Dentistry", fr: "Dentisterie" },
  dermatology: { en: "Dermatology", fr: "Dermatologie" },
  endocrinology: { en: "Endocrinology and chronic disease", fr: "Endocrinologie et maladies chroniques" },
  oncology: { en: "Oncology", fr: "Oncologie" },
  rehabilitation: { en: "Rehabilitation", fr: "Réadaptation" },
  surgery: { en: "Surgery and anaesthesia", fr: "Chirurgie et anesthésie" },
  emergency: { en: "Emergency medicine", fr: "Médecine d'urgence" },
  chronic: { en: "Chronic disease management", fr: "Gestion des maladies chroniques" },
  mental_health: { en: "Mental health and psychiatry", fr: "Santé mentale et psychiatrie" },
  ophthalmology: { en: "Ophthalmology", fr: "Ophtalmologie" },
  orthopedics: { en: "Orthopaedics", fr: "Orthopédie" },
  ent: { en: "ENT (Otolaryngology)", fr: "ORL" },
  urology: { en: "Urology", fr: "Urologie" },
  nephrology: { en: "Nephrology", fr: "Néphrologie" },
  neurology: { en: "Neurology", fr: "Neurologie" },
  pulmonology: { en: "Pulmonology", fr: "Pneumologie" },
  gastroenterology: { en: "Gastroenterology", fr: "Gastro-entérologie" },
  infectious: { en: "Infectious diseases", fr: "Maladies infectieuses" },
  hiv: { en: "HIV cohort care", fr: "Suivi cohorte VIH" },
  tb: { en: "Tuberculosis (TB) programme", fr: "Programme tuberculose (TB)" },
  malaria: { en: "Malaria care", fr: "Prise en charge du paludisme" },
};

const ALL_SCREENS: Record<string, PackageScreen> = {};

for (const def of SPECIALTY_PACKAGES) {
  const entries: Array<{ suffix: string; stage: Stage; enStage: string; frStage: string; groups: GroupLabel[] }> = [
    { suffix: "S01", stage: "ASSESSMENT", enStage: "assessment", frStage: "évaluation", groups: def.assessmentGroups },
    { suffix: "S02", stage: "TREATMENT", enStage: "treatment record", frStage: "dossier de traitement", groups: def.treatmentGroups },
    { suffix: "S03", stage: "FOLLOWUP", enStage: "follow-up", frStage: "suivi", groups: def.followupGroups },
  ];
  for (const e of entries) {
    const id = `${def.prefix}-${e.suffix}`;
    ALL_SCREENS[id] = {
      id,
      packageCode: def.code,
      pkg: def.code,
      stage: e.stage,
      kind: KIND[e.stage],
      en: `${def.en} ${e.enStage}`,
      fr: `${def.fr} : ${e.frStage}`,
      groups: e.groups,
    };
  }
}

export const ALL_PACKAGE_SCREENS: PackageScreen[] = Object.values(ALL_SCREENS);
/** Older name still imported by tests and fixtures. */
export const PACKAGE_SCREENS = ALL_PACKAGE_SCREENS;

/** Fixed map of the retired sequential addresses to package screens. */
export const LEGACY_SCREEN_ALIASES: Record<string, string> = {
  "M17-S05": "M17-P01-S01",
  "M17-S06": "M17-P01-S02",
  "M17-S07": "M17-P01-S03",
  "M17-S08": "M17-P02-S01",
  "M17-S09": "M17-P02-S02",
  "M17-S10": "M17-P02-S03",
  "M17-S11": "M17-P03-S01",
  "M17-S12": "M17-P03-S02",
  "M17-S13": "M17-P03-S03",
  "M17-S14": "M17-P04-S01",
  "M17-S15": "M17-P04-S02",
  "M17-S16": "M17-P04-S03",
  "M17-S17": "M17-P05-S01",
  "M17-S18": "M17-P05-S02",
  "M17-S19": "M17-P05-S03",
  "M17-S20": "M17-P06-S01",
  "M17-S21": "M17-P06-S02",
  "M17-S22": "M17-P06-S03",
  "M17-S23": "M17-P07-S01",
  "M17-S24": "M17-P07-S02",
  "M17-S25": "M17-P07-S03",
  "M17-S26": "M17-P08-S01",
  "M17-S27": "M17-P08-S02",
  "M17-S28": "M17-P08-S03",
};

export function packageScreen(id: string): PackageScreen | null {
  if (!id) return null;
  const upper = id.toUpperCase();
  if (ALL_SCREENS[upper]) return ALL_SCREENS[upper];
  // Older addresses M17-S05 … M17-S28 name one package screen each. The table is written out by key so a
  // change in the order of SPECIALTY_PACKAGES can never send an old address to another programme (SP-16).
  const legacy = Object.hasOwn(LEGACY_SCREEN_ALIASES, upper) ? LEGACY_SCREEN_ALIASES[upper] : null;
  if (legacy && ALL_SCREENS[legacy]) return ALL_SCREENS[legacy];
  return null;
}

export function packageName(pkg: string, lang: Locale = "en"): string {
  if (!pkg) return "—";
  const byUpper = SPECIALTY_PACKAGES.find(p => p.code === pkg.toUpperCase());
  if (byUpper) return byUpper[lang];
  const byLower = EXTRA_PACKAGE_LABELS[pkg.toLowerCase()];
  if (byLower) return byLower[lang];
  // An unknown code is shown as plain words ("Sports medicine"), never as the raw upper-case code.
  const words = pkg.replace(/_+/g, " ").trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "—";
}

export function composeRecord(
  groups: GroupLabel[],
  values: Record<number, string>,
  lang: Locale,
): string {
  const parts: string[] = [];
  groups.forEach((group, index) => {
    const text = (values[index] ?? "").trim();
    if (text) {
      parts.push(`[${group[lang]}]\n${text}`);
    }
  });
  return parts.join("\n\n");
}

export type RefusalKey = "no_package" | "no_episode" | "closed" | "treatment_not_started";

export function refusal(
  stage: Stage,
  active: boolean,
  status: string | null,
): RefusalKey | null {
  if (!active) return "no_package";
  if (!status) return "no_episode";
  if (status === "CLOSED" || status === "CANCELLED" || status === "COMPLETED") return "closed";
  if ((stage === "TREATMENT" || stage === "FOLLOWUP") && (status === "REGISTERED" || status === "ASSESSED" || status === "DRAFT")) {
    return "treatment_not_started";
  }
  return null;
}
