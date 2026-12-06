export type PackageScreen = { id: string; pkg: string; kind: string; en: string; fr: string };
export const KIND = { QUEUE: "queue", EPISODE: "episode", FORM: "form" } as const;
export function packageScreen(pkg: string, slug?: string): PackageScreen { return { id: pkg, pkg, kind: "episode", en: slug || pkg, fr: slug || pkg }; }
export function packageName(pkg: string, _lang?: string) { return pkg.replace(/_/g, " "); }
export function composeRecord(input: Record<string, unknown>) { return input; }
export function refusal(code?: string) { return { error: code || "service_unavailable" }; }
