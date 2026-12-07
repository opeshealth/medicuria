import type { Metadata } from 'next';
import {DisplayLanguageProvider} from '../components/app-shell/DisplayLanguageProvider';
import {requestLanguage} from '../lib/app-shell/request-language';
import './globals.css';
export const metadata: Metadata = {
  title: 'Medicuria',
  description: 'Africa medical intelligence synchronized',
  openGraph: {
    title: 'Medicuria',
    description: 'Africa medical intelligence synchronized',
    type: 'website',
  },
};
export default async function RootLayout({children}:{children:React.ReactNode}) {
  const language = await requestLanguage();
  return <html lang={language}><body><DisplayLanguageProvider language={language}>{children}</DisplayLanguageProvider></body></html>;
}
