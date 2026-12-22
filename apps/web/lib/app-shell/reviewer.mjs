/** The account of the hospital administrator who reviews the platform (deploy/synthetic/init/job-accounts.sh). It is offered "Switch account". */
export const REVIEWER_PERSONA="hospitalreviewer";
/** Whether this browser's own session is the reviewer's. Not verified here: the answer only decides whether a menu entry is shown. */
export function isReviewerToken(token){
 try{return JSON.parse(Buffer.from(String(token).split(".")[1],"base64url").toString("utf8")).medicuria_persona===REVIEWER_PERSONA;}
 catch{return false;}
}
