/**
 * Field lists for the specialty entry helpers (Issue #71). Labels only: no default value, no reference range,
 * no threshold, no score and no formula. A value appears in a summary only when the clinician typed it, and the
 * summary is written in the language of the screen. Units are the units the label asks for; nothing is converted.
 */
export type Locale = "en" | "fr";
type Pair = { en: string; fr: string };
export type MeasurementField = { key: string; label: Pair; unit?: string; type?: "text" | "number" | "date" };
export type Stage = "ASSESSMENT" | "TREATMENT" | "FOLLOWUP";
/** Which record section of each programme step receives the inserted summary (index into that step's groups in package-screens). */
export type MeasurementSet = { title: Pair; targetGroup: Record<Stage, number>; fields: MeasurementField[] };
const p = (en: string, fr: string): Pair => ({ en, fr });
const f = (key: string, en: string, fr: string, unit?: string, type: MeasurementField["type"] = "text"): MeasurementField => ({ key, label: p(en, fr), unit, type });

/** Keyed by the server's installed package codes (InstalledSpecialtyCodes.java). */
export const MEASUREMENT_SETS: Record<string, MeasurementSet> = {
  OBGYN: {
    title: p("Obstetric measurements", "Mesures obstétricales"), targetGroup: { ASSESSMENT: 0, TREATMENT: 3, FOLLOWUP: 0 },
    fields: [
      f("lmp", "Last menstrual period", "Date des dernières règles", undefined, "date"),
      f("gravida", "Gravida", "Gestité", undefined, "number"),
      f("para", "Para", "Parité", undefined, "number"),
      f("abortus", "Abortus", "Avortements", undefined, "number"),
      f("living", "Living children", "Enfants vivants", undefined, "number"),
      f("fundal", "Fundal height", "Hauteur utérine", "cm", "number"),
      f("fhr", "Fetal heart rate", "Rythme cardiaque fœtal", "/min", "number"),
      f("presentation", "Presentation", "Présentation"),
      f("dilation", "Cervical dilation", "Dilatation cervicale", "cm", "number"),
      f("bp", "Blood pressure", "Tension artérielle", "mmHg"),
      f("urineProtein", "Urine protein dipstick", "Protéinurie à la bandelette"),
    ],
  },
  PEDIATRICS_NEONATOLOGY: {
    title: p("Paediatric measurements", "Mesures pédiatriques"), targetGroup: { ASSESSMENT: 1, TREATMENT: 0, FOLLOWUP: 0 },
    fields: [
      f("weight", "Weight", "Poids", "kg", "number"),
      f("length", "Length or height", "Taille", "cm", "number"),
      f("rr", "Respiratory rate", "Fréquence respiratoire", "/min", "number"),
      f("hr", "Heart rate", "Fréquence cardiaque", "/min", "number"),
      f("spo2", "Oxygen saturation", "Saturation en oxygène", "%", "number"),
      f("capRefill", "Capillary refill time", "Temps de recoloration capillaire", "s", "number"),
      f("behaviour", "Behaviour", "Comportement"),
      f("immunization", "Immunization status", "Statut vaccinal"),
    ],
  },
  CARDIOLOGY: {
    title: p("Cardiovascular measurements", "Mesures cardiovasculaires"), targetGroup: { ASSESSMENT: 1, TREATMENT: 2, FOLLOWUP: 0 },
    fields: [
      f("sbp", "Systolic blood pressure", "Pression systolique", "mmHg", "number"),
      f("dbp", "Diastolic blood pressure", "Pression diastolique", "mmHg", "number"),
      f("hr", "Heart rate", "Fréquence cardiaque", "/min", "number"),
      f("rr", "Respiratory rate", "Fréquence respiratoire", "/min", "number"),
      f("spo2", "Oxygen saturation", "Saturation en oxygène", "%", "number"),
      f("temp", "Temperature", "Température", "°C", "number"),
      f("rhythm", "ECG rhythm as read", "Rythme ECG lu"),
      f("nyha", "NYHA class as assessed", "Classe NYHA évaluée"),
      f("lvef", "Left ventricular ejection fraction", "Fraction d’éjection ventriculaire gauche", "%", "number"),
    ],
  },
  ENDOCRINOLOGY_CHRONIC: {
    title: p("Metabolic and chronic care measurements", "Mesures métaboliques et suivi chronique"), targetGroup: { ASSESSMENT: 1, TREATMENT: 0, FOLLOWUP: 0 },
    fields: [
      f("height", "Height", "Taille", "cm", "number"),
      f("weight", "Weight", "Poids", "kg", "number"),
      f("hba1c", "HbA1c result with unit", "Résultat HbA1c avec unité"),
      f("glucose", "Fasting glucose result with unit", "Glycémie à jeun avec unité"),
      f("viralLoad", "Viral load result with unit", "Charge virale avec unité"),
      f("cd4", "CD4 count with unit", "Taux de CD4 avec unité"),
      f("tbPhase", "TB treatment phase", "Phase du traitement antituberculeux"),
      f("adherence", "Adherence as reported", "Observance déclarée"),
    ],
  },
  ONCOLOGY: {
    title: p("Oncology record details", "Éléments du dossier d’oncologie"), targetGroup: { ASSESSMENT: 0, TREATMENT: 0, FOLLOWUP: 0 },
    fields: [
      f("height", "Height", "Taille", "cm", "number"),
      f("weight", "Weight", "Poids", "kg", "number"),
      f("tnm", "TNM stage as documented", "Stade TNM documenté"),
      f("ecog", "ECOG performance status as assessed", "Statut ECOG évalué"),
      f("regimen", "Prescribed regimen", "Protocole prescrit"),
      f("cycle", "Cycle number", "Numéro de cycle", undefined, "number"),
      f("toxicity", "Toxicity grade as assessed", "Grade de toxicité évalué"),
    ],
  },
  REHABILITATION: {
    title: p("Functional assessment as scored", "Évaluation fonctionnelle notée"), targetGroup: { ASSESSMENT: 0, TREATMENT: 1, FOLLOWUP: 0 },
    fields: [
      f("mobility", "Mobility", "Mobilité"),
      f("transfers", "Transfers", "Transferts"),
      f("feeding", "Feeding", "Alimentation"),
      f("bathing", "Bathing", "Toilette"),
      f("dressing", "Dressing", "Habillage"),
      f("stairs", "Stairs", "Escaliers"),
      f("pain", "Pain score as reported", "Score de douleur déclaré"),
    ],
  },
};

/** "Label (unit): value" for each value the clinician typed, in the order of the form. Empty when nothing was typed. */
export function buildMeasurementSummary(set: MeasurementSet, values: Record<string, string>, lang: Locale): string {
  return set.fields
    .map(field => {
      const value = (values[field.key] ?? "").trim();
      if (!value) return null;
      return `${field.label[lang]}${field.unit ? ` (${field.unit})` : ""}: ${value}`;
    })
    .filter((line): line is string => line !== null)
    .join("\n");
}

export type FindingStatus = "NORMAL" | "ABNORMAL" | "MONITOR" | "URGENT";
export const FINDING_STATUS: ({ code: FindingStatus } & Pair)[] = [
  { code: "NORMAL", en: "Normal", fr: "Normal" },
  { code: "ABNORMAL", en: "Abnormal", fr: "Anormal" },
  { code: "MONITOR", en: "To monitor", fr: "À surveiller" },
  { code: "URGENT", en: "Urgent", fr: "Urgent" },
];
const statusWord = (code: string, lang: Locale) => FINDING_STATUS.find(s => s.code === code)?.[lang] ?? "";

/** One line per row that has any text; the status is written in words, in the language of the screen. */
export function buildFindingsSummary(rows: { category: string; finding: string; status: string; note: string }[], lang: Locale): string {
  const fallback = lang === "fr" ? "Constat" : "Finding";
  return rows
    .filter(r => r.category.trim() || r.finding.trim() || r.note.trim())
    .map(r => {
      const status = statusWord(r.status, lang);
      return `- ${r.category.trim() || fallback}: ${r.finding.trim() || "—"}${status ? ` [${status}]` : ""}${r.note.trim() ? ` — ${r.note.trim()}` : ""}`;
    })
    .join("\n");
}
