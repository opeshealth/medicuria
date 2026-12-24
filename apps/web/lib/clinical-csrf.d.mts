// Refuses a clinical write that did not come from our own page.
// Types only: the code and the reasons are in clinical-csrf.mjs; a change there is made here too.
export declare function csrfMatches(request:Request):boolean;
