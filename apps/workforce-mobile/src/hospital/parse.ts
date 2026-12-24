/** Reads the hospital's public name, address and seal. */
export type HospitalIdentity = { configured: boolean; name: string | null; city: string | null; address: string | null; phone: string | null; email: string | null; sealUri: string | null };
export const NO_IDENTITY: HospitalIdentity = Object.freeze({ configured: false, name: null, city: null, address: null, phone: null, email: null, sealUri: null });

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null);
/** Pictures the phone can draw; anything else is left out. SVG is not accepted: it can carry script and React Native cannot draw it. */
const SEAL = /^image\/(png|jpeg|webp)$/;

/** Reads the public answer (or the copy the phone kept). */
export function parseIdentity(raw: unknown): HospitalIdentity {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = text(o.hospitalName) ?? text(o.name);
  if (o.configured !== true || !name) return NO_IDENTITY;
  const kept = typeof o.sealUri === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.sealUri) ? o.sealUri : null;
  const type = text(o.sealMediaType), body = typeof o.sealBase64 === 'string' ? o.sealBase64.replace(/\s+/g, '') : '';
  const seal = type && SEAL.test(type) && body && /^[A-Za-z0-9+/=]+$/.test(body) ? `data:${type};base64,${body}` : kept;
  return { configured: true, name, city: text(o.city), address: text(o.address), phone: text(o.phone), email: text(o.email), sealUri: seal };
}
