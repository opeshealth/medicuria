export const INSTALLED_SPECIALTY_CODES: readonly string[] = [
  "OBSTETRICS",
  "PEDIATRICS",
  "CARDIOLOGY",
  "DENTISTRY",
  "DERMATOLOGY",
  "ENDOCRINOLOGY",
  "ONCOLOGY",
  "REHABILITATION",
];

export type InstalledSpecialtyCode = (typeof INSTALLED_SPECIALTY_CODES)[number];
