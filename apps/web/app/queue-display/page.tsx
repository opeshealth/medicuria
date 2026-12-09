import {QueueDisplay} from "../../components/queue-display/QueueDisplay";
import {Logo} from "../../components/brand/Brand";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {bilingualTitle} from "../../lib/app-shell/page-title";
import styles from "../../components/queue-display/queue-display.module.css";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Waiting room · Medicuria","Salle d’attente · Medicuria",{robots:{index:false,follow:false},referrer:"no-referrer"});

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const one=(v:string|string[]|undefined)=>typeof v==="string"?v:undefined;

/**
 * The waiting-room screen of one consultation point (M03 calling). The page itself holds no data: the queue numbers and doors are read with the
 * signed-in display account, and no name is ever shown. ?point=<id>&voice=en|fr|en,fr chooses the point and the languages the calls are spoken in.
 */
export default async function QueueDisplayPage({searchParams}:{searchParams:Promise<{point?:string|string[];lang?:string|string[];voice?:string|string[]}>}){
 const params=await searchParams,locale=await requestLanguage(params.lang);
 const point=one(params.point),pointId=point&&UUID.test(point)?point:null;
 const asked=(one(params.voice)??locale).split(",").filter((v):v is "en"|"fr"=>v==="en"||v==="fr");
 const voices=asked.length?[...new Set(asked)]:[locale];
 const other=locale==="fr"?"en":"fr";
 const switchTo="/queue-display?"+new URLSearchParams({...(pointId?{point:pointId}:{}),lang:other,...(one(params.voice)?{voice:voices.join(",")}:{})}).toString();
 return <main className={styles.page} lang={locale}>
  <header className={styles.header}><Logo height={30}/>
   <a href={switchTo} hrefLang={other}>{locale==="fr"?"English":"Français"}</a>
  </header>
  <QueueDisplay lang={locale} pointId={pointId} voices={voices}/>
 </main>;
}
