// Source-contract tests read component source; user-visible EN/FR text now lives in lib/ops-lang/i18n.ts.
// This helper returns every English and French table value so a test can assert the wording still exists.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const i18n = await import(pathToFileURL(resolve(import.meta.dirname, "../../apps/web/lib/ops-lang/i18n.ts")).href);
export const langText = [...Object.values(i18n.en), ...Object.values(i18n.fr)].join("\n");
export const langTables = {en: i18n.en, fr: i18n.fr};
export const readSource = p => readFileSync(resolve(import.meta.dirname, "../..", p), "utf8");
