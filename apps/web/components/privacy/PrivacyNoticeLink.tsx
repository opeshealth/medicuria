"use client";
import Link from "next/link";
import {ShieldCheck} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";

/** The way from "My profile" to the hospital's privacy notice. */
export function PrivacyNoticeLink(){
 const [lang]=useShellLanguage();
 return <p><Link className="button-secondary" href={"/privacy-notice?lang="+lang}><ShieldCheck aria-hidden="true"/>{lang==="fr"?"Protection des données":"Privacy notice"}</Link></p>;
}
