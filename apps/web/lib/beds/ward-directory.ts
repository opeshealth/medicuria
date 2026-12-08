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

export type WardMeta = {
 wardNumber: string;
 specialty: WardSpecialty;
 floor: { en: string; fr: string };
 wing: { en: string; fr: string };
 roundingHours: number;
};

export const WARD_DIRECTORY: Record<string, WardMeta> = {
 "MED-A": {
  wardNumber: "W-01",
  specialty: "MEDICINE",
  floor: { en: "Floor 2", fr: "2e étage" },
  wing: { en: "East Wing", fr: "Aile Est" },
  roundingHours: 2,
 },
 "SURG-B": {
  wardNumber: "W-02",
  specialty: "SURGERY",
  floor: { en: "Floor 2", fr: "2e étage" },
  wing: { en: "West Wing", fr: "Aile Ouest" },
  roundingHours: 2,
 },
 ICU: {
  wardNumber: "W-03",
  specialty: "ICU",
  floor: { en: "Floor 3", fr: "3e étage" },
  wing: { en: "North Wing", fr: "Aile Nord" },
  roundingHours: 1,
 },
 "MAT-1": {
  wardNumber: "W-04",
  specialty: "MATERNITY",
  floor: { en: "Floor 1", fr: "1er étage" },
  wing: { en: "South Wing", fr: "Aile Sud" },
  roundingHours: 2,
 },
 "PED-1": {
  wardNumber: "W-05",
  specialty: "PEDIATRICS",
  floor: { en: "Floor 1", fr: "1er étage" },
  wing: { en: "East Wing", fr: "Aile Est" },
  roundingHours: 2,
 },
 "OBS-ED": {
  wardNumber: "W-06",
  specialty: "EMERGENCY",
  floor: { en: "Ground Floor", fr: "Rez-de-chaussée" },
  wing: { en: "Acute Wing", fr: "Aile Urgences" },
  roundingHours: 1,
 },
 "ISO-1": {
  wardNumber: "W-07",
  specialty: "ISOLATION",
  floor: { en: "Floor 3", fr: "3e étage" },
  wing: { en: "South Wing", fr: "Aile Sud" },
  roundingHours: 1,
 },
};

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

export function resolveWardInfo(w: {
 ward: string;
 name?: string;
 wardNumber?: string;
 specialty?: string;
 floor?: string;
 wing?: string;
 roundingHours?: number;
}, lang: "en" | "fr"): {
 wardNumber: string;
 specialty: WardSpecialty;
 floor: string;
 wing: string;
 roundingHours: number;
 Icon: LucideIcon;
 specialtyLabel: string;
} {
 const known = WARD_DIRECTORY[w.ward.toUpperCase()];
 const specialty = inferWardSpecialty(w.ward, w.name, w.specialty || known?.specialty);
 const wardNumber = w.wardNumber || known?.wardNumber || w.ward.toUpperCase();
 const floor = w.floor || (known ? known.floor[lang] : lang === "fr" ? "Étage principal" : "Main Floor");
 const wing = w.wing || (known ? known.wing[lang] : lang === "fr" ? "Bâtiment central" : "Central Block");
 const roundingHours = w.roundingHours ?? known?.roundingHours ?? 2;
 return {
  wardNumber,
  specialty,
  floor,
  wing,
  roundingHours,
  Icon: wardSpecialtyIcon(specialty),
  specialtyLabel: wardSpecialtyLabel(specialty, lang),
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
