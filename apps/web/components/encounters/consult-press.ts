/**
 * "Consult" on a row opens that patient ready to write (owner, 24 Dec). The patient travels in memory (PatientTaskLink); the address says only that
 * the press was "Consult", never who. The page reads it once and takes it out of the address, so a refresh does not start anything a second time.
 */
export const CONSULT_PRESS={do:"consult"} as const;
export function takeConsultPress():boolean{
 if(typeof window==="undefined")return false;
 const url=new URL(window.location.href);
 if(url.searchParams.get("do")!==CONSULT_PRESS.do)return false;
 url.searchParams.delete("do");
 window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
 return true;
}
