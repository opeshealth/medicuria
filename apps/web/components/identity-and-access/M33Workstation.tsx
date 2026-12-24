/** Chooses the page for an access screen (/workforce/access-admin and the clinical area, module M33): the page drawn in 15-administration-it.html for
 * the administration and IT jobs, the older one for any other job. */
import {notFound} from "next/navigation";
import type {Screen} from "./GrantAdminWorkbench";
import type {ScreensId} from "./ScreensWorkbench";
import {GrantAdminWorkbench,PractitionerRegistry,ScreensWorkbench} from "./M33Lazy";
import {AdminItWithClassic,StaffPageFromAddress} from "./admin-it/AdminItWithClassicLazy";
import {pageFor,roleForProfile} from "../../lib/identity-and-access/admin-it/model";
import type {ReactNode} from "react";
const grantIds=["M33-S03","M33-S05"] as const;
const screenIds=["M33-S01","M33-S02","M33-S04","M33-S06","M33-S07"] as const;
export const M33_SCREEN_IDS=[...grantIds,...screenIds];

/** The forms the drawn pages do not carry yet stay available under the drawn page, exactly as they were, until their service steps take the drawn fields. */
function classic(screen:string):ReactNode{
 if(screen==="M33-S03"||screen==="M33-S05")return <GrantAdminWorkbench screen={screen as Screen}/>;
 if(screen==="M33-S04")return <><ScreensWorkbench screen="M33-S04"/><PractitionerRegistry/></>;
 if(screen==="M33-S07")return <ScreensWorkbench screen={screen as ScreensId}/>;
 return null;
}

/** The screens as they were before the drawn pages, for a job that is none of the drawing's administration and IT roles. */
function legacy(screen:string):ReactNode{
 if(screen==="M33-S03"||screen==="M33-S05")return <GrantAdminWorkbench screen={screen as Screen}/>;
 if(screen==="M33-S04")return <><ScreensWorkbench screen="M33-S04"/><PractitionerRegistry/></>;
 // One way to add staff (22 December 2026): the older account form is replaced by the pages that start from the HR file.
 if(screen==="M33-S01"||screen==="M33-S02")return <StaffPageFromAddress page={screen==="M33-S01"?"accounts":"onboarding"}/>;
 return <ScreensWorkbench screen={screen as ScreensId}/>;
}

/** The drawn pages of drawing 15-administration-it for the access screens (staff accounts, onboarding, roles, privileges, reviews, sessions, emergency access). */
export function M33Workstation({screen,profile}:{screen:string;profile?:string|null}){
 if(!(M33_SCREEN_IDS as readonly string[]).includes(screen))notFound();
 if(!roleForProfile(profile))return <>{legacy(screen)}</>;
 return <AdminItWithClassic screenId={screen} profile={profile} classic={classic(screen)} classicOn={[pageFor(screen)??"",...(screen==="M33-S04"?["competency"]:[])]}
  label={screen==="M33-S03"||screen==="M33-S05"?"Profiles and grants":"Current forms"}/>;
}
