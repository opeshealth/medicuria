/** The names under which the page size, staff app address and privacy notice are read, whoever chose them. */
export type Env=Record<string,string|undefined>;
const NAMES:[string,string][]=[["pageSize","MEDICURIA_DISPLAY_SIZE"],["staffAppDownload","MEDICURIA_STAFF_APP_URL"],["privacyNoticeEn","MEDICURIA_PRIVACY_NOTICE_EN"],
 ["privacyNoticeFr","MEDICURIA_PRIVACY_NOTICE_FR"],["privacyNoticeVersion","MEDICURIA_PRIVACY_NOTICE_VERSION"]];
/**
 * What the hospital saved on the settings page (answer of GET /api/v1/operations/public/hospital-identity) over what this server was installed with.
 * A value the hospital never chose is null in the answer and leaves the installed one in force; empty text is a choice (the usual address, the standard notice).
 */
export function withHospitalDisplay(answer:unknown,installed:Env):Env{
 const saved=(answer as {display?:Record<string,unknown>|null}|null)?.display,out:Env={};
 for(const [key,name] of NAMES){const v=saved?.[key];out[name]=typeof v==="string"?v:installed[name];}
 return out;
}
