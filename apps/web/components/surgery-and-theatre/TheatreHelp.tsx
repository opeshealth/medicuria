"use client";
/**
 * Theatre "Help" page (13-theatre.html helpPage): "How this workspace works." and the card "Common tasks" with the three drawn topics
 * (a case, a set, a failed load), in the drawn words of words13 (English and French). Static guidance: it shows no patient data.
 */
import {CircleHelp} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {Card,Head} from "../drawn-work/DrawnWork";
import {Kv,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {TheatreShell} from "./TheatreShell";

export const THEATRE_HELP_TOPICS:[string,string][]=[
 ["A case, start to finish","Book, consent, assess, ready, sign in, time out, operate, counts, sign out, recovery, handover."],
 ["A set, start to finish","Receive, clean, pack, sterilise, check, release, issue."],
 ["A failed load","Sets are held and go back to cleaning; recall traces the patients."],
];
export function TheatreHelp(){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 return <div lang={l}><TheatreShell>
  <Head icon={CircleHelp} title={w("Help")} sub={w("How this workspace works.")}/>
  <Card id="th-help" title={w("Common tasks")}><Kv rows={THEATRE_HELP_TOPICS.map(([k,v])=>[w(k),w(v)] as [string,string])}/></Card>
 </TheatreShell></div>;
}
