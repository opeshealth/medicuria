/**
 * Which typed fields a route needs, from its code: a drip or vein, another injection, neither, or not known (then the places are offered, not required).
 * The service asks for the place by the same rule (DoseAdministrationModel.siteAsked), and the phone has its own copy (src/ward/doseDetails.ts).
 * @param {string|null|undefined} code
 * @returns {"VEIN"|"INJECTION"|"NONE"|"UNKNOWN"}
 */
export function routeUse(code){
 const c=(code??"").toUpperCase();
 if(/^(IV($|[^A-Z])|INTRAVEN|47625008$)/.test(c))return "VEIN";
 if(/^((IM|SC|ID|IO)($|[^A-Z])|INTRAMUSC|SUBCUT|INTRADERM|PARENTER|78421000$|34206005$|372464004$)/.test(c))return "INJECTION";
 if(/^((PO|PR|SL|NG|TD)($|[^A-Z])|ORALE?|BY_MOUTH|RECT|TOPIC|INHAL|NEBUL|SUBLING|BUCC|NASAL|OPHTH|OTIC|VAGIN|TRANSDERM|26643006$)/.test(c))return "NONE";
 return "UNKNOWN";
}
