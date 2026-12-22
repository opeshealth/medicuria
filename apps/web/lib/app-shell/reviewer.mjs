/** The hospital administrator, the hospital director and the three technical reviewers who review the platform (deploy/synthetic/init/job-accounts.sh). They are offered "Switch account". */
export const REVIEWER_PERSONAS=Object.freeze(["hospitalreviewer","hospitalreviewer2","hospitalreviewer3","hospitalreviewer4","hospitalreviewer5"]);
export const isReviewerPersona=persona=>REVIEWER_PERSONAS.includes(persona);
/** Whether this browser's own session is the reviewer's. Not verified here: the answer only decides whether a menu entry is shown. */
export function isReviewerToken(token){
 try{return isReviewerPersona(JSON.parse(Buffer.from(String(token).split(".")[1],"base64url").toString("utf8")).medicuria_persona);}
 catch{return false;}
}
