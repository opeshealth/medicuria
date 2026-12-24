"use client";
/**
 * Entry of the drawn administration and IT screens (drawing 15). Mount <AdminItFromAddress screenId profile/> for any screen id in
 * ADMIN_IT_SCREEN_IDS: it reads ?view= and ?record= from the address, picks the drawn page and shows it for the role. The sidebar (role-nav.json
 * drawn entries) is the way between pages; there is no tab strip here because the drawing has none.
 */
import {useSearchParams} from "next/navigation";
import type {ReactNode} from "react";
import {Dw15} from "../../drawn/Dw15";
import {canOpen,isRegister,pageFor,roleForProfile,type RoleKey} from "../../../lib/identity-and-access/admin-it/model";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {Head,PhaseMessage} from "./ui";
import {HelpPage,HomePage,NoticesPage,ReportsPage,SettingsPage} from "./Pages";
import {RegisterPage} from "./Register";
import {StaffAccountsPage} from "./StaffAccounts";
import {StaffOnboardingPage} from "./StaffOnboarding";
import {OlderFormsProvider} from "./OlderForms";
import css from "./admin-it.module.css";

export function AdminItScreen({page,role,record,user,below}:{page:string;role:RoleKey;record?:string|null;user?:string|null;below?:ReactNode}){
 const [shell]=useShellLanguage();const lang=shell==="fr"?"fr":"en";const t=TEXT[lang];
 if(!canOpen(role,page))return <Dw15 className={css.root}><Head icon="ban" title={t.denied} sub={t.deniedNote}/><PhaseMessage phase="forbidden" lang={lang}/></Dw15>;
 if(page==="home")return <HomePage role={role} user={user}/>;
 if(page==="reports")return <ReportsPage role={role}/>;
 if(page==="settings")return <SettingsPage role={role}/>;
 if(page==="notices")return <NoticesPage/>;
 if(page==="help")return <HelpPage role={role}/>;
 if(page==="accounts")return <StaffAccountsPage role={role} user={user} record={record} below={below}/>;
 if(page==="onboarding")return <StaffOnboardingPage staffId={record}/>;
 if(isRegister(page))return <RegisterPage page={page} role={role} record={record} below={below} user={user}/>;
 return null;
}

/** The same two pages for a job outside the drawing's five roles that may open M33-S01 or M33-S02: there is one way to add staff. The server decides what each person may do. */
export function StaffPageFromAddress({page}:{page:"accounts"|"onboarding"}){
 const record=useSearchParams().get("record");
 return <div data-module-id="M33" data-screen-id={page==="accounts"?"M33-S01":"M33-S02"}>{page==="accounts"?<StaffAccountsPage role="admin" record={record}/>:<StaffOnboardingPage staffId={record}/>}</div>;
}

/** `profile` is the shell's role profile (R-code); `role` names the drawing's role directly. Either one is enough. */
export function AdminItFromAddress({screenId,profile,role,user,below}:{screenId:string;profile?:string|null;role?:RoleKey;user?:string|null;below?:(page:string)=>ReactNode}){
 const q=useSearchParams();
 const page=pageFor(screenId,q.get("view"));
 const r=role??roleForProfile(profile,page);
 if(!r||!page)return null;
 const forms=canOpen(r,page)?below?.(page):null;
 const drawn=<AdminItScreen page={page} role={r} record={q.get("record")} user={user} below={forms}/>;
 return forms?<OlderFormsProvider>{drawn}</OlderFormsProvider>:drawn;
}
