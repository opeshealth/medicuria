/**
 * The kind of each ward (medicine, surgery, maternity and others) with its icon and label, and the labels of bed equipment, for the bed
 * board.
 * A kind the hospital recorded is used as it is; without one it is worked out from the ward code and name, for display only.
 */
import {
 Activity,
 Baby,
 BedDouble,
 Biohazard,
 Building2,
 HeartPulse,
 Scissors,
 ShieldAlert,
 Siren,
 Stethoscope,
 Wind,
 type LucideIcon,
} from "lucide-react";

export type WardSpecialty =
 | "MEDICINE"
 | "SURGERY"
 | "ICU"
 | "MATERNITY"
 | "PEDIATRICS"
 | "EMERGENCY"
 | "ISOLATION"
 | "GENERAL";

export type BedEquipment =
 | "OXYGEN"
 | "MONITOR"
 | "VENTILATOR"
 | "ISOLATION"
 | "TELEMETRY"
 | "CRIB";

export function inferWardSpecialty(code: string, name?: string, explicit?: string): WardSpecialty {
 const raw = `${explicit || ""} ${code || ""} ${name || ""}`.toUpperCase();
 if (raw.includes("ICU") || raw.includes("INTENSIVE") || raw.includes("REANIM")) return "ICU";
 if (raw.includes("SURG") || raw.includes("CHIR") || raw.includes("POST-OP") || raw.includes("ORTHO")) return "SURGERY";
 if (raw.includes("MAT") || raw.includes("OBST") || raw.includes("POSTNAT")) return "MATERNITY";
 if (raw.includes("PED") || raw.includes("PAED") || raw.includes("NEONAT") || raw.includes("NICU")) return "PEDIATRICS";
 if (raw.includes("ISO") || raw.includes("INFECT") || raw.includes("QUARANT")) return "ISOLATION";
 if (raw.includes("OBS") || raw.includes("EMERG") || raw.includes("URG") || raw.includes("ACUTE")) return "EMERGENCY";
 if (raw.includes("MED") || raw.includes("CARDIO") || raw.includes("INTERN")) return "MEDICINE";
 return "GENERAL";
}

/** Optional text from ward setup: trimmed, or undefined when it was not set up. */
const setUp = (v: string | undefined | null): string | undefined => {
 const s = typeof v === "string" ? v.trim() : "";
 return s ? s : undefined;
};

/**
 * What the screens show about a ward, taken only from the ward record the beds service returns. Hospital setup lives in the admin
 * panel, never in code: a ward number, floor, wing, specialty or round frequency that was not set up is left undefined (or null) and
 * the screen leaves it out. Nothing is invented, and no round frequency is assumed. The icon is a picture chosen from the ward's own
 * code and name; the specialty label is shown only when setup gives the specialty.
 */
export function resolveWardInfo(w: {
 ward: string;
 name?: string;
 wardNumber?: string;
 specialty?: string;
 floor?: string;
 wing?: string;
 roundingHours?: number | null;
}, lang: "en" | "fr"): {
 wardNumber?: string;
 specialty: WardSpecialty;
 floor?: string;
 wing?: string;
 /** Hours between nursing rounds from ward setup; null when the ward has none set up (never a default). */
 roundingHours: number | null;
 Icon: LucideIcon;
 specialtyLabel?: string;
} {
 const explicit = setUp(w.specialty);
 const specialty = inferWardSpecialty(w.ward, w.name, explicit);
 const hours = w.roundingHours;
 return {
  wardNumber: setUp(w.wardNumber),
  specialty,
  floor: setUp(w.floor),
  wing: setUp(w.wing),
  roundingHours: typeof hours === "number" && Number.isInteger(hours) && hours > 0 ? hours : null,
  Icon: wardSpecialtyIcon(specialty),
  specialtyLabel: explicit ? wardSpecialtyLabel(specialty, lang) : undefined,
 };
}

export function wardSpecialtyIcon(specialty: WardSpecialty): LucideIcon {
 switch (specialty) {
  case "MEDICINE":
   return Stethoscope;
  case "SURGERY":
   return Scissors;
  case "ICU":
   return HeartPulse;
  case "MATERNITY":
   return Baby;
  case "PEDIATRICS":
   return Baby;
  case "EMERGENCY":
   return Siren;
  case "ISOLATION":
   return Biohazard;
  default:
   return Building2;
 }
}

export function wardSpecialtyLabel(specialty: WardSpecialty, lang: "en" | "fr"): string {
 const labels: Record<WardSpecialty, { en: string; fr: string }> = {
  MEDICINE: { en: "Internal Medicine", fr: "Médecine interne" },
  SURGERY: { en: "Surgery", fr: "Chirurgie" },
  ICU: { en: "Critical Care", fr: "Réanimation / USI" },
  MATERNITY: { en: "Maternity", fr: "Maternité" },
  PEDIATRICS: { en: "Pediatrics", fr: "Pédiatrie" },
  EMERGENCY: { en: "Emergency Obs.", fr: "Observation Urgences" },
  ISOLATION: { en: "Isolation", fr: "Isolement" },
  GENERAL: { en: "Inpatient Ward", fr: "Service d'hospitalisation" },
 };
 return labels[specialty][lang];
}

export function equipmentInfo(code: string, lang: "en" | "fr"): { label: string; Icon: LucideIcon } {
 switch (code.toUpperCase()) {
  case "OXYGEN":
   return { label: lang === "fr" ? "O₂ mural" : "Wall O₂", Icon: Wind };
  case "MONITOR":
   return { label: lang === "fr" ? "Moniteur" : "Monitor", Icon: Activity };
  case "VENTILATOR":
   return { label: lang === "fr" ? "Respirateur" : "Ventilator", Icon: HeartPulse };
  case "ISOLATION":
   return { label: lang === "fr" ? "Pression nég." : "Neg. pressure", Icon: ShieldAlert };
  case "TELEMETRY":
   return { label: lang === "fr" ? "Télémétrie" : "Telemetry", Icon: Activity };
  case "CRIB":
   return { label: lang === "fr" ? "Berceau / Pédiatrie" : "Pediatric crib", Icon: Baby };
  default:
   return { label: code, Icon: BedDouble };
 }
}
