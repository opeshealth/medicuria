"use client";
/**
 * What the signed-in person is known not to be allowed to read, from the statuses the server worked out for this page (module-status.mjs, READS).
 * A screen asks here before a read, so it never sends one that can only be refused, and it says in words that the job may not see that part.
 * A hint only: it grants nothing, the services decide. What is not known counts as allowed, and the service answers.
 */
import {createContext,useContext} from "react";

export type ReadName="statPrepare"|"statApprove"|"statSubmit"|"statReopen"|"staffNames"|"statistics"|"opsStatistics"|"pharmacyStatistics"|"pharmacyStock"|"patients"|"patientNames"|"patientSearch"|"duplicates"|"allergies"|"arrivals"|"emergencyIntake"|"triageEntry"|"bedOutcomes"|"maternity"|"maternityForms"|"labOrder"|"nursingRecord"|"stayWrite"|"imagingAudit"|"imagingDraft"|"imagingApprove"|"imagingBook"|"imagingVerify"|"imagingAcquire"|"imagingSchedule"|"imagingReport"|"imagingViewer"|"imagingRequest"|"imagingCancel"|"specialty"|"restrictedSpecialty"|"theatre"|"theatreIncoming"|"theatreReceivers"|"theatreAnaesthesiaEntry"|"theatreMedicineEntry"|"theatreSettingsPropose"|"theatreSettingsApprove"
 |"transportRequests"|"bloodRequests"|"theatreBook"|"bloodTrace"|"bloodEmergencySign"|"billing"|"insurerShares"|"medicinePrices"|"insurerAnswer"|"claimAnswer"|"claimSend"|"coverAdd"|"coverDesk"|"insuranceCancel"|"claimPrepare"|"claimCheck"|"claimConfirm"|"claimMoney"|"claimAppeal"|"appealAnswer"|"coverCheck"|"insurerRequest"|"referralCreate"|"referralSign"|"referralSend"|"referralCancel"|"referralReview"|"referralTransfer"|"referralAttend"|"referralEscalate"|"referralAnswer"|"referralClose"|"stockRequests"|"stockItems"|"stockCount"|"stockReceive"|"hospitalIncidents"|"accessRequests"|"adminSteps"|"recordTrail"|"documentCreate"|"documentSign"|"accessReviewSteps"|"inbox"|"hospitalSettings"|"backupSettings"|"offlineSettings"|"programmeCoverage"|"healthIds"|"healthIdCounts"|"patientCover"|"insurers"|"insurerAdd"|"insurerActivate"|"programmeFollowUp"|"programmeFinance"|"hrStaff"|"hrLeave"|"stockOffice"|"hrRosters"|"hrAttendance"|"hrAttendanceImports"|"hrProfileReviews"|"hrVisitors"|"operationsList"|"competencies"|"privacyOffice"|"consentCreate"|"consentList"|"referrals"|"transport"|"rulesInForce";
type Statuses=Readonly<Record<string,string>>;

const allowed=(statuses:Statuses|null,read:ReadName)=>statuses?.["read."+read]!=="role";

/** Given by the shell around every signed-in page. */
export const ViewerAccess=createContext<Statuses|null>(null);
/** For what a component draws: the same answer on the server and in the browser. */
export function useMayRead(read:ReadName):boolean{return allowed(useContext(ViewerAccess),read);}

/** The same for several reads in one component (a list of tiles). */
export function useMayReadAny():(read:ReadName)=>boolean{const statuses=useContext(ViewerAccess);return read=>allowed(statuses,read);}

/** May this person change the settings behind that right? Only a right the service said is missing answers no; null (not a known right) is left to the service. */
export function useMayChange(right:string|null):boolean{const statuses=useContext(ViewerAccess);return !right||statuses?.["set."+right]!=="role";}

/**
 * Is this module switched on ("M25", "PROGRAMMES")? Any page asks here before it shows a card, a button or a link of ANOTHER module: hide it, or
 * say that the module is switched off. No only when the hospital switched it off; a missing right is another question (useMayRead).
 */
export function useModuleOn(id:string):boolean{return isOn(useContext(ViewerAccess),id);}
/** Switched on, and not known to be outside this person's job. What is not known counts as open: the page itself then answers. */
export function useModuleOpen(id:string):boolean{const statuses=useContext(ViewerAccess);return isOn(statuses,id)&&statuses?.[id]!=="role";}
const isOn=(statuses:Statuses|null,id:string)=>statuses?.[id==="PROGRAMMES"?"programmes":id]!=="off";

/** The parts whose steps can be told apart from reading (module-status.mjs, ACTS). */
export type ActsName="M15"|"M16"|"M17"|"M18"|"M20"|"M23"|"M25"|"M26"|"M27"|"M36"|"M38"|"terminology"|"formulary"|"programmes.surveillance"|"programmes.coverage"|"programmes.finance"|"programmes.exchange"|"programmes.feedback";
/** Does this person only look at this part? True only when the service listed nothing but reading rights; the page then leaves its steps out. */
export function useLooksOnly(part:ActsName|null|undefined):boolean{const statuses=useContext(ViewerAccess);return !!part&&statuses?.["acts."+part]==="role";}

// For loaders that are not components (they run in the browser only, after the shell has drawn).
let current:Statuses|null=null;
/** Called by the shell. Never kept on the server, where one process serves many people. */
export function setViewerAccess(statuses:Statuses|null):void{if(typeof window!=="undefined")current=statuses;}
export function mayRead(read:ReadName):boolean{return allowed(current,read);}
/** The same answer as useModuleOn, for loaders that are not components. */
export function moduleOn(id:string):boolean{return isOn(current,id);}
