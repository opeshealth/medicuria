export type Device = { id: string; label?: string; boundAt?: string };
export function savedBinding(): Device | null { return null; }
export async function bindDevice(_label?: string): Promise<Device | null> { return null; }
export async function forgetBinding(): Promise<void> {}
export async function openDevice(): Promise<Device | null> { return null; }
export async function readSession() { return null; }
