/** Whether a critical imaging finding still stands: its report may have been sent back for correction, or replaced by a newer one. Said in words beside the
 *  finding; it stays open until a doctor acknowledges it. A service that does not send findingState still says when the report itself was sent back. */
export function findingState(alert){
 const state=alert?.findingState??(alert?.reportStatus==="RETURNED"?"RETURNED":null);
 if(state==="RETURNED")return "RETURNED";
 if(state==="REPLACED")return alert.laterCriticalFinding===true?"REPLACED_CRITICAL":alert.laterCriticalFinding===false?"REPLACED_NOT_CRITICAL":"REPLACED";
 return null;
}
export const FINDING_WORDS=Object.freeze({
 en:Object.freeze({RETURNED:"Sent back for correction; wait for the new report",REPLACED:"Replaced by a newer report; read it",REPLACED_CRITICAL:"Replaced by a newer report, which is critical too",REPLACED_NOT_CRITICAL:"Replaced by a newer report, which is not critical"}),
 fr:Object.freeze({RETURNED:"Renvoyé pour correction ; attendez le nouveau compte rendu",REPLACED:"Remplacé par un compte rendu plus récent ; lisez-le",REPLACED_CRITICAL:"Remplacé par un compte rendu plus récent, critique lui aussi",REPLACED_NOT_CRITICAL:"Remplacé par un compte rendu plus récent, non critique"}),
});
/** The words for one alert, or null while the finding stands. */
export const findingWords=(alert,lang)=>{const s=findingState(alert);return s?FINDING_WORDS[lang][s]:null;};
