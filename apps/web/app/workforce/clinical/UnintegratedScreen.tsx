"use client";
import {House} from "lucide-react";
import {screenLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {Button,StateMessage} from "../../../components/dashboards/kit";

/** A screen of the register that this hospital has not switched on. It shows no form, no record and no action. */
export type CanonicalRouteSpec={
 id:string;module:string;name:string;layout:"F"|"L"|"D"|"X"|"B"|"T"|"H";
 data_input_groups:string;primary_action:string;
};
const copy={
 en:{off:"This function is not switched on at your hospital yet. Ask the administrator if you need it.",home:"Go to my work"},
 fr:{off:"Cette fonction n’est pas encore activée dans votre hôpital. Adressez-vous à l’administrateur si vous en avez besoin.",home:"Aller à mon travail"}
} as const;

export default function UnintegratedScreen({screen}:{screen:CanonicalRouteSpec}){
 const [locale]=useShellLanguage(),t=copy[locale];
 return <section lang={locale} data-canonical-route={screen.id} data-domain-state="unintegrated" data-layout={screen.layout}>
  <h1>{screenLabel(screen.id,locale)}</h1>
  <StateMessage kind="empty" message={t.off} action={<Button variant="primary" icon={House} href="/workforce">{t.home}</Button>}/>
 </section>;
}
