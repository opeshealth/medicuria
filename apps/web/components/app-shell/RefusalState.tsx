"use client";
/** The shared "you cannot use this here" message of the work screens: not permitted, signed out, switched off or unreachable, each with what to do
 * next. It explains an answer of the server; it decides nothing. */
import {type ReactNode} from "react";
import {LogIn} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {refusalKind,type RefusalKind} from "../../lib/app-shell/module-status.mjs";
import styles from "./app-shell.module.css";

const TEXT:Record<RefusalKind,{en:[string,string];fr:[string,string]}>={
 off:{en:["This module is switched off","The hospital has switched it off, so its pages and its work are closed. A hospital administrator can switch it on in the control panel, under Modules. Nothing recorded is lost."],
  fr:["Ce module est désactivé","L’hôpital l’a désactivé : ses pages et son travail sont fermés. Un administrateur de l’hôpital peut l’activer dans le panneau de configuration, sous Modules. Rien de ce qui est enregistré n’est perdu."]},
 role:{en:["Your role does not have access","You are signed in, but your role has no permission for this screen. Ask your administrator to grant it, or sign in with an account that has it."],
  fr:["Votre rôle n’a pas accès","Vous êtes connecté, mais votre rôle n’a pas la permission pour cet écran. Demandez-la à votre administrateur ou connectez-vous avec un compte autorisé."]},
 shift:{en:["No active shift for this workspace","Check your shift with the person who manages your roster, then refresh this page."],
  fr:["Aucune période de travail active pour cet espace","Vérifiez votre planning auprès de votre responsable, puis actualisez cette page."]},
 setup:{en:["This module is not set up","A required service or setting is missing on this deployment. An administrator must complete the setup."],
  fr:["Ce module n’est pas configuré","Un service ou un paramètre requis manque sur ce déploiement. Un administrateur doit terminer la configuration."]},
 unreachable:{en:["The service cannot be reached","The service did not answer in time. If you were saving, look first whether it is saved, then try again. Contact support if it continues."],
  fr:["Le service est injoignable","Le service n’a pas répondu à temps. Si vous enregistriez, regardez d’abord si c’est enregistré, puis réessayez. Contactez l’assistance si le problème persiste."]},
 signin:{en:["Sign-in required","Your session is missing or has expired. Sign in with your hospital account."],
  fr:["Connexion requise","Votre session est absente ou a expiré. Connectez-vous avec votre compte hospitalier."]},
};
export function refusalTitle(kind:RefusalKind,lang:"en"|"fr"){return TEXT[kind][lang][0];}

/** The one way a screen says it cannot serve this request: what is wrong and what fixes it. Callers wrap it in their alert live region. */
export function RefusalState({kind,status,code,children}:{kind?:RefusalKind;status?:number;code?:string;children?:ReactNode}){
 const [lang]=useShellLanguage();
 const resolved=kind??refusalKind(status,code);
 // What a role may not open is simply absent: no notice is shown. The server still refuses. A module switched off while its screen was open says so:
 // the menus leave it out, but an empty page would look broken.
 if(resolved==="role")return null;
 const [title,body]=TEXT[resolved][lang];
 return <div className={styles.refusal} data-refusal={resolved} lang={lang}>
  <h2>{title}</h2><p>{body}</p>{children}
  {resolved==="signin"&&<a href="/login"><LogIn size={20} aria-hidden="true"/>{lang==="fr"?"Se connecter":"Sign in"}</a>}
 </div>;
}
