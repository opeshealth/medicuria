import type { Metadata } from 'next';
import {preload} from 'react-dom';
import {DisplayLanguageProvider} from '../components/app-shell/DisplayLanguageProvider';
import {StyleRecovery} from '../components/app-shell/StyleRecovery';
import {SteadyReads} from '../components/app-shell/SteadyReads';
import {RecordReasonDialog} from '../components/restricted-records/RecordReasonDialog';
import {requestLanguage} from '../lib/app-shell/request-language';
import './globals.css';
/** Description in the language of the request (audit I18N-08). */
export async function generateMetadata(): Promise<Metadata> {
  const description = (await requestLanguage()) === 'fr' ? 'Système d’information hospitalier intégré' : 'Integrated Hospital Information System';
  return {title: 'Medicuria IHIS', description, openGraph: {title: 'Medicuria IHIS', description, type: 'website'}};
}
export default async function RootLayout({children}:{children:React.ReactNode}) {
  const language = await requestLanguage();
  // The text font is asked for with the page itself, so labels are not drawn in another font first and then change width.
  preload('/fonts/inter/InterVariable.woff2', {as: 'font', type: 'font/woff2', crossOrigin: 'anonymous'});
  return <html lang={language}><body><StyleRecovery/><DisplayLanguageProvider language={language}>{children}<SteadyReads/><RecordReasonDialog/></DisplayLanguageProvider></body></html>;
}
