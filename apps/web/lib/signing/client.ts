export class SigningError extends Error {
  status: number;
  code: string;
  constructor(code: string, status = 400, message?: string) { super(message || code); this.code = code; this.status = status; }
}
export const Commands = {};
export async function attest(_payload?: unknown) { throw new SigningError("signing_not_connected", 503); }
export async function clinical(_path?: string, _init?: unknown) { return { ok: false, status: 503, code: "signing_not_connected" }; }
export async function operations(_path?: string, _init?: unknown) { return { ok: false, status: 503, code: "signing_not_connected" }; }
