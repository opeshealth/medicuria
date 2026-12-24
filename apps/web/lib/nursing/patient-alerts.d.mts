// Every open observation alert. null means not read, never "no alert".
// Types only: the code and the reasons are in patient-alerts.mjs; a change there is made here too.
export function readOpenAlerts(fetcher?:typeof fetch):Promise<Record<string,unknown>[]|null>;
