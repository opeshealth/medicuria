import {cookies} from "next/headers";
import Link from "next/link";
import {PatientPortal} from "../../../components/m18/PatientPortal";
import {patientCookieName} from "../../../lib/m18/patient-policy";
import {parseLocale} from "../../../lib/m18/documents";

export const dynamic = "force-dynamic";

const TEXT = {
 en: {title: "Patient portal", signin: "Sign in required",
  body: "Patient sign-in is provided by the verified patient session. No patient session is present, so no portal content is shown.",
  na: "The patient portal is not available",
  naBody: "Patient sign-in is not configured on this deployment, so the portal is closed.",
  docs: "Portal document samples", lang: "Francais"},
 fr: {title: "Portail patient", signin: "Connexion requise",
  body: "La connexion patient est assuree par la session patient verifiee. Aucune session patient n'est presente : aucun contenu du portail n'est affiche.",
  na: "Le portail patient n'est pas disponible",
  naBody: "La connexion patient n'est pas configuree sur ce deploiement : le portail est ferme.",
  docs: "Modeles de documents du portail", lang: "English"}
} as const;

/** Server component. Fails closed: the portal client mounts only when a patient session cookie is configured AND present.
 * Presence is not authentication: the API route and P03 session verification still decide every call. */
export default async function PatientPortalPage({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}) {
 const locale = parseLocale((await searchParams).lang);
 const t = TEXT[locale];
 const name = patientCookieName();
 const present = name !== null && (await cookies()).has(name);
 return <main lang={locale} style={{maxWidth: "64rem", margin: "1rem auto", padding: "0 1rem"}}>
  <nav aria-label={t.title}><Link href={"/portal/patient?lang=" + (locale === "fr" ? "en" : "fr")} hrefLang={locale === "fr" ? "en" : "fr"}>{t.lang}</Link>{" "}
   <Link href={"/portal/documents?lang=" + locale}>{t.docs}</Link></nav>
  {present ? <PatientPortal /> : <section role="alert" aria-labelledby="pp-h">
   <h1 id="pp-h">{name === null ? t.na : t.signin}</h1>
   <p>{name === null ? t.naBody : t.body}</p>
  </section>}
 </main>;
}
