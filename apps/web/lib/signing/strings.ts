export type SignatureRow = { id: string; signerName?: string; signedAt?: string; reason?: string; status?: string };
export type SignerKey = { id: string; fingerprint?: string; status?: string };
export const SIGNATURE_REASONS = ["AUTHOR","VERIFIER","WITNESS","COSIGNER"] as const;
export const KEY_REASONS = ["ROTATION","COMPROMISE","RETIREMENT"] as const;
export const STRINGS: Record<"en" | "fr", Record<string, string>> = {
  en: { sign: "Sign", attest: "Attest", cancel: "Cancel", unavailable: "Signing service not connected" },
  fr: { sign: "Signer", attest: "Attester", cancel: "Annuler", unavailable: "Service de signature non connecté" },
};
export function say(lang: "en" | "fr", key: string): string { return STRINGS[lang]?.[key] ?? key; }
