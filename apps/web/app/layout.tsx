import type { Metadata } from 'next';
import {DisplayLanguageProvider} from '../components/app-shell/DisplayLanguageProvider';
import {requestLanguage} from '../lib/app-shell/request-language';
import './globals.css';
/** Description in the language of the request (audit I18N-08). */
export async function generateMetadata(): Promise<Metadata> {
  const description = (await requestLanguage()) === 'fr' ? 'Intelligence médicale africaine synchronisée' : 'Africa medical intelligence synchronized';
  return {title: 'Medicuria', description, openGraph: {title: 'Medicuria', description, type: 'website'}};
}
export default async function RootLayout({children}:{children:React.ReactNode}) {
  const language = await requestLanguage();
  return <html lang={language}><body><DisplayLanguageProvider language={language}>{children}</DisplayLanguageProvider></body></html>;
}
