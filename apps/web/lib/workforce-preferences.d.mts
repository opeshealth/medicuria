export type UiPreferences = {
  language: "en" | "fr";
  timeFormat: "12h" | "24h";
  density: "comfortable" | "compact";
  contrast: "standard" | "high";
  motion: "system" | "reduced";
  theme: "light" | "dark";
};

export declare const PREFERENCE_KEY: string;
export declare function defaultPreferences(): UiPreferences;
export declare function sanitizePreferences(raw: unknown): UiPreferences;
export declare function sessionOnlyPreferences(p: UiPreferences): UiPreferences;
export declare function encodePreferences(raw: UiPreferences): string;
export declare function decodePreferences(text: string | null): UiPreferences;
export declare function formatTime(raw: string, locale: "en" | "fr", format: "12h" | "24h"): string;
