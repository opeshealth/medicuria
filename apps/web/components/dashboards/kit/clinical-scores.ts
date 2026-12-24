/**
 * Deterministic Royal College of Physicians NEWS2 & Paediatric Early Warning Score (PEWS)
 * calculators shared across M06 Vitals/Observations and NurseDashboard clinical worklists.
 */

export type AvpuLevel = "A" | "C" | "V" | "P" | "U";

export type VitalsInput = {
 respiratoryRate?: number | null;
 spo2?: number | null;
 onSupplementalOxygen?: boolean;
 spo2Scale2?: boolean; // Hypercapnic respiratory failure target 88–92%
 systolicBp?: number | null;
 heartRate?: number | null;
 temperatureC?: number | null;
 avpu?: AvpuLevel;
};

export type ScoreBand = "low" | "low-medium" | "medium" | "high";

export type ClinicalScoreResult = {
 total: number;
 band: ScoreBand;
 hasExtremeSingleParameter: boolean;
 breakdown: { parameter: string; value: string; score: number }[];
 clinicalResponse: { en: string; fr: string };
};

/** NEWS2 early warning score of an adult. A reading that is missing adds no points, so the caller must say when the set is incomplete. One reading that
 * scores 3 is reported on its own (hasExtremeSingleParameter). */
export function calculateNews2(input: VitalsInput): ClinicalScoreResult {
 const breakdown: { parameter: string; value: string; score: number }[] = [];
 let extreme = false;

 const add = (parameter: string, value: string, score: number) => {
  if (score >= 3) extreme = true;
  breakdown.push({ parameter, value, score });
 };

 if (typeof input.respiratoryRate === "number" && Number.isFinite(input.respiratoryRate)) {
  const rr = input.respiratoryRate;
  const s = rr <= 8 || rr >= 25 ? 3 : rr >= 21 ? 2 : rr <= 11 ? 1 : 0;
  add("Respiratory rate", `${rr} /min`, s);
 }

 if (typeof input.spo2 === "number" && Number.isFinite(input.spo2)) {
  const sp = input.spo2;
  let s = 0;
  if (input.spo2Scale2) {
   if (sp <= 83) s = 3;
   else if (sp <= 85) s = 2;
   else if (sp <= 87) s = 1;
   else if (sp <= 92) s = 0;
   else if (!input.onSupplementalOxygen) s = 0;
   else if (sp <= 94) s = 1;
   else if (sp <= 96) s = 2;
   else s = 3;
  } else {
   if (sp <= 91) s = 3;
   else if (sp <= 93) s = 2;
   else if (sp <= 95) s = 1;
   else s = 0;
  }
  add("SpO2", `${sp}%`, s);
 }

 if (input.onSupplementalOxygen) {
  add("Air / O2", "Supplemental O2", 2);
 }

 if (typeof input.systolicBp === "number" && Number.isFinite(input.systolicBp)) {
  const bp = input.systolicBp;
  const s = bp <= 90 || bp >= 220 ? 3 : bp <= 100 ? 2 : bp <= 110 ? 1 : 0;
  add("Systolic BP", `${bp} mmHg`, s);
 }

 if (typeof input.heartRate === "number" && Number.isFinite(input.heartRate)) {
  const hr = input.heartRate;
  const s = hr <= 40 || hr >= 131 ? 3 : hr >= 111 ? 2 : hr <= 50 || hr >= 91 ? 1 : 0;
  add("Pulse", `${hr} bpm`, s);
 }

 if (input.avpu) {
  const s = input.avpu === "A" ? 0 : 3;
  add("Consciousness", input.avpu, s);
 }

 if (typeof input.temperatureC === "number" && Number.isFinite(input.temperatureC)) {
  const t = input.temperatureC;
  const s = t <= 35.0 ? 3 : t >= 39.1 ? 2 : t <= 36.0 || t >= 38.1 ? 1 : 0;
  add("Temperature", `${t.toFixed(1)} °C`, s);
 }

 const total = breakdown.reduce((acc, row) => acc + row.score, 0);
 let band: ScoreBand = "low";
 if (total >= 7) band = "high";
 else if (total >= 5) band = "medium";
 else if (extreme) band = "low-medium";
 else band = "low";

 const responses: Record<ScoreBand, { en: string; fr: string }> = {
  low: {
   en: "Routine monitoring (every 4–12 hours per ward protocol).",
   fr: "Surveillance de routine (toutes les 4 à 12 h selon le protocole).",
  },
  "low-medium": {
   en: "Urgent ward-based nurse assessment; review monitoring frequency (hourly).",
   fr: "Évaluation infirmière urgente en unité ; surveillance horaire recommandée.",
  },
  medium: {
   en: "Urgent clinician review within 30 minutes; consider escalation of care.",
   fr: "Avis médical urgent sous 30 minutes ; envisager une escalade de soins.",
  },
  high: {
   en: "Emergency assessment by critical care / senior physician immediately; continuous monitoring.",
   fr: "Évaluation d’urgence immédiate par médecin senior / réanimation ; monitorage continu.",
  },
 };

 return {
  total,
  band,
  hasExtremeSingleParameter: extreme,
  breakdown,
  clinicalResponse: responses[band],
 };
}

/** Paediatric early warning score from three observed scores (0 to 3), plus 2 for persistent nebulisers or vomiting. */
export function calculatePews(input: {
 behaviorScore: 0 | 1 | 2 | 3;
 cardiovascularScore: 0 | 1 | 2 | 3;
 respiratoryScore: 0 | 1 | 2 | 3;
 persistentNebsOrVomiting?: boolean;
}): ClinicalScoreResult {
 const extra = input.persistentNebsOrVomiting ? 2 : 0;
 const total = input.behaviorScore + input.cardiovascularScore + input.respiratoryScore + extra;
 const extreme = input.behaviorScore === 3 || input.cardiovascularScore === 3 || input.respiratoryScore === 3;
 const band: ScoreBand = total >= 5 ? "high" : total >= 3 || extreme ? "medium" : total >= 2 ? "low-medium" : "low";
 return {
  total,
  band,
  hasExtremeSingleParameter: extreme,
  breakdown: [
   { parameter: "Behaviour", value: `${input.behaviorScore}/3`, score: input.behaviorScore },
   { parameter: "Cardiovascular", value: `${input.cardiovascularScore}/3`, score: input.cardiovascularScore },
   { parameter: "Respiratory", value: `${input.respiratoryScore}/3`, score: input.respiratoryScore },
   ...(extra ? [{ parameter: "Nebs / Vomiting", value: "Persistent", score: extra }] : []),
  ],
  clinicalResponse:
   band === "high"
    ? { en: "Immediate paediatric rapid response / senior registrar review.", fr: "Réponse pédiatrique d’urgence / avis senior immédiat." }
    : band === "medium"
     ? { en: "Escalate to charge nurse and attending paediatrician within 30 min.", fr: "Alerter l’infirmière chef et le pédiatre sous 30 min." }
     : { en: "Continue routine paediatric observation schedule.", fr: "Poursuivre la surveillance pédiatrique habituelle." },
 };
}
